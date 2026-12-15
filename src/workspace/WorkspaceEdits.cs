using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

// Only the workspace scope can enter this branch. The project allowlist and
// Full Access are deliberately irrelevant here. No target directory is created.
static partial class WorkspaceReader {
    sealed class Edit {
        public string name { get; set; }
        public string version { get; set; }
        public string bytes { get; set; }
        public string digest { get; set; }
        public string id { get; set; }
    }

    static string Hash(byte[] bytes) {
        using (var sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "").ToLowerInvariant();
    }

    static void ValidateText(byte[] bytes) {
        if (bytes.Length > MaxBytes) throw new InvalidDataException();
        string text = Utf8.GetString(bytes);
        if (Regex.IsMatch(text, @"[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\u202A-\u202E\u2066-\u2069]") ||
            Sensitive(text) || Regex.IsMatch(text, @"\b(?:password|passcode|api[ _-]?key|access token|refresh token|private key)\b", RegexOptions.IgnoreCase))
            throw new InvalidDataException();
    }

    static byte[] ReadBytes(FileStream stream, string path) {
        if (stream.Length > MaxBytes || !Verified(stream.SafeFileHandle, path, false)) throw new IOException();
        var bytes = new byte[(int)stream.Length];
        for (int i = 0; i < bytes.Length;) {
            int count = stream.Read(bytes, i, bytes.Length - i);
            if (count == 0) throw new IOException();
            i += count;
        }
        if (stream.Length != bytes.Length || !Verified(stream.SafeFileHandle, path, false)) throw new IOException();
        return bytes;
    }

    // Bind a revision to bytes, file identity and last-write time, including
    // replacement by another file whose text happens to be identical.
    static string Version(SafeFileHandle handle, byte[] bytes) {
        Info info;
        if (!GetFileInformationByHandle(handle, out info)) throw new IOException();
        return Hash(bytes) + ":" + info.Volume + ":" + info.IndexHigh + ":" + info.IndexLow +
            ":" + info.Written.dwHighDateTime + ":" + info.Written.dwLowDateTime;
    }

    static FileStream OpenOriginal(string path) {
        var file = CreateFile(path, 0x80000000, FileShare.Read, IntPtr.Zero, OpenExisting, OpenReparsePoint, IntPtr.Zero);
        if (file.IsInvalid) {
            var error = Marshal.GetLastWin32Error();
            file.Dispose();
            if (error == 2) return null; // Only ERROR_FILE_NOT_FOUND means a new document.
            throw new IOException();
        }
        if (!Verified(file, path, false)) { file.Dispose(); throw new IOException(); }
        return new FileStream(file, FileAccess.Read);
    }

    static object WithTarget(string name, Func<string, object> action) {
        var parts = name.Split('/');
        if (name.Length > 200 || parts.Length > 7 || !Array.TrueForAll(parts, ValidPart) ||
            !Regex.IsMatch(name, @"\.(?:txt|md)\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))
            throw new IOException();
        return Descend(Root, parts, 0, action);
    }

    static object Descend(string folder, string[] parts, int i, Func<string, object> action) {
        using (var dir = OpenDirectory(folder)) {
            if (!Verified(dir, folder, true)) throw new IOException();
            var path = Path.Combine(folder, parts[i]);
            return i + 1 == parts.Length ? action(path) : Descend(path, parts, i + 1, action);
        }
    }

    // A missing file has no identity yet. Bind creation to its parent directory.
    static string NewVersion(string path) {
        string parent = Path.GetDirectoryName(path);
        using (var dir = OpenDirectory(parent)) {
            Info info;
            if (!Verified(dir, parent, true) || !GetFileInformationByHandle(dir, out info)) throw new IOException();
            return "new:" + info.Volume + ":" + info.IndexHigh + ":" + info.IndexLow;
        }
    }

    static object Snapshot(string path) {
        using (var stream = OpenOriginal(path)) {
            if (stream == null) return new { version = NewVersion(path), bytes = "" };
            var data = ReadBytes(stream, path);
            ValidateText(data);
            return new { version = Version(stream.SafeFileHandle, data), bytes = Convert.ToBase64String(data) };
        }
    }

    static bool MatchesDigest(string path, string expected) {
        using (var stream = OpenOriginal(path))
            return stream != null && Hash(ReadBytes(stream, path)) == expected;
    }

    static void WriteNew(string path, byte[] bytes) {
        bool created = false;
        try {
            using (var stream = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None)) {
                created = true;
                if (!Verified(stream.SafeFileHandle, path, false)) throw new IOException();
                stream.Write(bytes, 0, bytes.Length);
                stream.Flush(true);
            }
        } catch {
            if (created) File.Delete(path);
            throw;
        }
    }

    // Lock the verified file identities for the duration of the rename.
    // Use write access to enlist both paths. A read-only transactional handle
    // would not keep an external writer out after closing the stream.
    [DllImport("ktmw32.dll", SetLastError = true)]
    static extern SafeFileHandle CreateTransaction(IntPtr attributes, IntPtr uow, uint options,
        uint isolation, uint flags, uint timeout, IntPtr description);
    [DllImport("ktmw32.dll", SetLastError = true)]
    static extern bool CommitTransaction(SafeFileHandle tx);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFileTransacted(string name, uint access, FileShare share,
        IntPtr attributes, uint creation, uint flags, IntPtr template, SafeFileHandle tx,
        IntPtr miniVersion, IntPtr extended);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern bool MoveFileTransacted(string source, string target, IntPtr progress,
        IntPtr data, uint flags, SafeFileHandle tx);

    // The production build omits these calls. The fault fixture supplies the implementation.
    static partial void Checkpoint(string phase, string path);

    sealed class UnsupportedVolume : IOException {}

    static IOException SaveFailure(int error) {
        // Unsupported API, volume, or remote transaction manager.
        if (error == 1 || error == 50 || error == 120 || error == 6805 || error == 6831)
            return new UnsupportedVolume();
        return new IOException();
    }

    static FileStream Enlist(string path, SafeFileHandle tx, bool create = false) {
        var handle = CreateFileTransacted(path, 0xC0000000, FileShare.Read, IntPtr.Zero,
            create ? 1u : OpenExisting, OpenReparsePoint, IntPtr.Zero, tx, IntPtr.Zero, IntPtr.Zero);
        if (handle.IsInvalid) {
            int error = Marshal.GetLastWin32Error();
            handle.Dispose();
            if (!create && error == 2) return null;
            throw SaveFailure(error);
        }
        if (!Verified(handle, path, false)) { handle.Dispose(); throw new IOException(); }
        return new FileStream(handle, FileAccess.ReadWrite);
    }

    static object Apply(Edit edit, string path, byte[] proposed) {
        string temp = Path.Combine(Path.GetDirectoryName(path), ".velsa-" + edit.id + ".tmp");
        using (var tx = CreateTransaction(IntPtr.Zero, IntPtr.Zero, 0, 0, 0, 4000, IntPtr.Zero)) {
            if (tx.IsInvalid) throw SaveFailure(Marshal.GetLastWin32Error());
            // Staging belongs to the transaction too. Closing an uncommitted
            // transaction rolls it back without deleting anything by pathname.
            using (var stage = Enlist(temp, tx, true)) {
                Checkpoint("during-write", temp);
                stage.Write(proposed, 0, proposed.Length);
                stage.Flush(true);
                stage.Position = 0;
                if (Hash(ReadBytes(stage, temp)) != edit.digest) throw new IOException();
            }
            bool create = edit.version.StartsWith("new:", StringComparison.Ordinal);
            if (create && edit.version != NewVersion(path))
                return new { error = "Destination folder changed. Request a new preview." };
            using (var current = Enlist(path, tx)) {
                if (current == null ? !create : create || Version(current.SafeFileHandle, ReadBytes(current, path)) != edit.version)
                    return new { error = "File changed since preview. Request a new preview." };
            }
            Checkpoint("before-rename", path);
            if (!MoveFileTransacted(temp, path, IntPtr.Zero, IntPtr.Zero, create ? 0u : 1u, tx))
                throw SaveFailure(Marshal.GetLastWin32Error());
            if (!CommitTransaction(tx)) throw SaveFailure(Marshal.GetLastWin32Error());
        }
        Checkpoint("after-commit", path);
        if (!MatchesDigest(path, edit.digest)) throw new IOException();
        return new VerifiedEdit { verified = edit.digest, id = edit.id };
    }

    // One durable receipt per approved operation, containing no document body.
    // A pending receipt can only be reconciled by reading, never by replay.
    static object Commit(Edit edit, string folder) {
        if (!Regex.IsMatch(edit.id, @"\A[a-f0-9]{32}\z")) throw new IOException();
        var bytes = Convert.FromBase64String(edit.bytes);
        ValidateText(bytes);
        if (Hash(bytes) != edit.digest || String.IsNullOrEmpty(edit.version)) throw new IOException();
        string prefix = Path.Combine(folder, edit.id);
        if (File.Exists(prefix + ".verified") || File.Exists(prefix + ".unverified"))
            return new { error = "This operation was already processed. Nothing repeated." };
        var prior = Recover(folder, edit.name);
        if (prior.Count != 0 || File.Exists(prefix + ".pending"))
            return new { error = String.Join(" ", prior.ToArray()) + " Nothing repeated. Request a fresh preview." };
        var receipt = new JavaScriptSerializer().Serialize(new { name = edit.name, digest = edit.digest });
        WriteNew(prefix + ".pending", Utf8.GetBytes(receipt));
        object result;
        try {
            result = WithTarget(edit.name, path => Apply(edit, path, bytes));
        } catch (Exception error) {
            if (error is UnsupportedVolume || error is DllNotFoundException || error is EntryPointNotFoundException)
                return new { error = "Save unverified. This location needs Windows transactional file support. No automatic retry." };
            return new { error = "Save unverified. Check the file before trying again. No automatic retry." };
        }
        bool verified = result is VerifiedEdit;
        File.Move(prefix + ".pending", prefix + (verified ? ".verified" : ".unverified"));
        return result;
    }

    sealed class VerifiedEdit {
        public string verified { get; set; }
        public string id { get; set; }
    }

    static System.Collections.Generic.List<string> Recover(string folder, string target = null) {
        var notices = new System.Collections.Generic.List<string>();
        foreach (string path in Directory.EnumerateFiles(folder, "*.pending")) {
            if (!Regex.IsMatch(Path.GetFileName(path), @"\A[a-f0-9]{32}\.pending\z")) continue;
            try {
                Edit receipt;
                using (var stream = OpenOriginal(path)) {
                    receipt = new JavaScriptSerializer().Deserialize<Edit>(Utf8.GetString(ReadBytes(stream, path)));
                }
                if (target != null && !String.Equals(target, receipt.name, StringComparison.OrdinalIgnoreCase)) continue;
                bool verified = (bool)WithTarget(receipt.name, p => MatchesDigest(p, receipt.digest));
                File.Move(path, Path.ChangeExtension(path, verified ? "verified" : "unverified"));
                notices.Add(receipt.name + (verified ? " matches the approved bytes." : " is unverified. Check the file."));
            } catch {
                notices.Add("An interrupted save is unverified. Check your workspace.");
            }
        }
        return notices;
    }

    static object RunEdit(string action, string value) {
        try {
            if (action == "snapshot") return WithTarget(value, Snapshot);
            string folder = Path.Combine(Environment.CurrentDirectory, ".velsa");
            if (action == "recover" && !Directory.Exists(folder)) return new { results = new string[0] };
            if (action != "recover") Directory.CreateDirectory(folder);
            using (var dir = OpenDirectory(folder)) {
                if (!Verified(dir, folder, true)) throw new IOException();
                // Serialize commits and reconciliation across app windows.
                string gate = Path.Combine(folder, "edits.lock");
                using (var file = CreateFile(gate, 0xC0000000, FileShare.None, IntPtr.Zero, 4, OpenReparsePoint, IntPtr.Zero)) {
                    if (!Verified(file, gate, false)) throw new IOException();
                    if (action == "recover") return new { results = Recover(folder).ToArray() };
                    var edit = new JavaScriptSerializer().Deserialize<Edit>(value);
                    return Commit(edit, folder);
                }
            }
        } catch {
            return new { error = action == "snapshot" ? "Cannot preview. Check the exact name, folders, links, lock, UTF-8, sensitive content and 32 KiB limit." :
                "Save status unverified. Check the workspace. No automatic retry." };
        }
    }
}
