using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using Microsoft.Win32.SafeHandles;

// One local operation per process. The parent fixes the project directory.
// Open the final component itself and verify the same handle used for reading.
static partial class WorkspaceReader {
    const uint OpenExisting = 3, OpenReparsePoint = 0x00200000, BackupSemantics = 0x02000000;
    const int MaxBytes = 32768;
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    static readonly string Root = Path.Combine(Environment.CurrentDirectory, "workspace");

    [StructLayout(LayoutKind.Sequential)]
    struct Info {
        public FileAttributes Attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME Created, Accessed, Written;
        public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    static extern SafeFileHandle CreateFile(string path, uint access, FileShare share,
        IntPtr security, uint creation, uint flags, IntPtr template);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    static extern uint GetFinalPathNameByHandle(SafeFileHandle handle, StringBuilder path, uint size, uint flags);
    [DllImport("kernel32.dll")]
    static extern bool GetFileInformationByHandle(SafeFileHandle handle, out Info info);

    // Adding a source file to the project does not automatically expose it.
    static readonly string[] ProjectFiles = {
        "README.md", "PLAN.md", "CODING-PLAN.md",
        "src/cli.ts", "src/demo.ts", "src/core/identity.ts", "src/core/live-chat.ts",
        "src/memory/memory.ts", "src/memory/learning.ts", "src/memory/store.ts",
        "src/terminal/demo-request.ts", "src/terminal/keys.ts", "src/terminal/layout.ts",
        "src/terminal/orb.ts", "src/terminal/session.ts", "src/terminal/sixel.ts",
        "src/terminal/text.ts", "src/terminal/writer.ts",
        "src/workspace/tools.ts", "src/workspace/WorkspaceReader.cs"
    };

    static bool ValidPart(string part) {
        return part.Length <= 96 &&
            Regex.IsMatch(part, @"\A[\p{L}\p{N}][\p{L}\p{M}\p{N} _.-]*\z") &&
            !part.EndsWith(".") && !part.EndsWith(" ") && !part.Contains("..") && !part.Contains(" .") &&
            !Regex.IsMatch(part, @"^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)|^(?:project|node_modules|dist|build|vendor|dependencies|coverage|venv|__pycache__)$|(?:^|[_. -])(?:secrets?|passwords?|credentials?|tokens?|auth|private|api[ _-]?keys?|memory|vault|keyring|env)(?:[_. -]|$)",
                RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }

    static bool Supported(string name) {
        return Regex.IsMatch(name, @"\.(?:txt|md|csv|json)\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }

    static bool Sensitive(string text) {
        return Regex.IsMatch(text, @"sk-[\w-]{12,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:password|api[ _-]?key|access[ _-]?token|refresh[ _-]?token|passcode|client[ _-]?secret|authorization|token|secret)[""']?\s*[:=]\s*[""']?[\w./+-]{4,}",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    }

    static bool Verified(SafeFileHandle handle, string path, bool directory) {
        Info info;
        if (handle.IsInvalid || !GetFileInformationByHandle(handle, out info)) return false;
        var flags = info.Attributes;
        if ((flags & (FileAttributes.ReparsePoint | FileAttributes.Device | FileAttributes.System |
                      FileAttributes.Offline | FileAttributes.Hidden)) != 0) return false;
        if (directory != flags.HasFlag(FileAttributes.Directory) || (!directory && info.Links != 1)) return false;
        var buffer = new StringBuilder(512);
        uint n = GetFinalPathNameByHandle(handle, buffer, 512, 0);
        return n > 0 && n < 512 && String.Equals(buffer.ToString(), @"\\?\" + path, StringComparison.Ordinal);
    }

    static string Read(string path, bool project) {
        using (var file = CreateFile(path, 0x80000000, FileShare.Read, IntPtr.Zero, OpenExisting, OpenReparsePoint, IntPtr.Zero)) {
            if (!Verified(file, path, false)) throw new IOException();
            using (var stream = new FileStream(file, FileAccess.Read)) {
                if (stream.Length > (project ? 65536 : MaxBytes)) throw new InvalidDataException();
                var bytes = new byte[(int)stream.Length];
                int offset = 0;
                while (offset < bytes.Length) {
                    int count = stream.Read(bytes, offset, bytes.Length - offset);
                    if (count == 0) throw new IOException();
                    offset += count;
                }
                if (stream.Length != bytes.Length || !Verified(file, path, false)) throw new IOException();
                string text = Utf8.GetString(bytes).TrimStart('\uFEFF');
                if (Regex.IsMatch(text, @"[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\u202A-\u202E\u2066-\u2069]"))
                    throw new DecoderFallbackException();
                if (Sensitive(text) || (!project && Regex.IsMatch(text, @"\b(?:password|passcode|api[ _-]?key|access token|refresh token|private key)\b", RegexOptions.IgnoreCase)))
                    throw new UnauthorizedAccessException();
                return text;
            }
        }
    }

    sealed class Scan {
        public string Action, Value;
        public bool Project, Limited;
        public string Scope;
        bool Eligible(string name) {
            if (!Project) return Supported(name);
            bool doc = Supported(name);
            bool source = Regex.IsMatch(name, @"\.(?:ts|cs|js|mjs|css|html|cmd)$", RegexOptions.IgnoreCase);
            return Scope == "code" ? source : Scope == "docs" ? doc : doc || source;
        }
        public int Count, Skipped;
        public List<string> Results = new List<string>();
        public string Name, Text, Error;

        public void Visit(string path, string relative) {
            try {
                string text = Read(path, Project);
                if (Action == "read") { Name = relative; Text = text; return; }
                if (Action == "list") { Results.Add(relative); return; }
                int number = 0;
                using (var reader = new StringReader(text)) {
                    string line;
                    while ((line = reader.ReadLine()) != null) {
                        number++;
                        int hit = line.IndexOf(Value, StringComparison.OrdinalIgnoreCase);
                        if (hit < 0) continue;
                        if (Results.Count == 20) { Limited = true; break; }
                        int start = Math.Max(0, hit - 48);
                        int end = Math.Min(line.Length, hit + Value.Length + 80);
                        if (Char.IsLowSurrogate(line[start])) start--;
                        if (Char.IsHighSurrogate(line[end - 1])) end++;
                        Results.Add(relative + ":" + number + "  " + line.Substring(start, end-start));
                    }
                }
            } catch (Exception e) {
                if (Action == "read") Error = e is InvalidDataException ?
                    (Project ? "File exceeds 64 KiB." : "File exceeds 32 KiB.") :
                    e is UnauthorizedAccessException ? "Possible credentials. File excluded." :
                    e is DecoderFallbackException ? "Expected plain UTF-8 text." : "File is locked, linked or unavailable.";
                else Skipped++;
            }
        }

        // Keep every parent open without delete sharing through the child read.
        public void Walk(string folder, string prefix, int depth) {
            using (var dir = OpenDirectory(folder)) {
                if (!Verified(dir, folder, true)) {
                    if (depth == 0 || Action == "read") Error = "Workspace folder unavailable or unsafe.";
                    else Skipped++;
                    return;
                }
                var entries = new List<string>();
                foreach (string path in Directory.EnumerateFileSystemEntries(folder)) {
                    if (++Count > 512) { Error = "Workspace exceeds the 512 entry limit."; return; }
                    var part = Path.GetFileName(path);
                    if (Project && Regex.IsMatch(part, @"^(?:workspace|providers|package-lock\.json|key-store\.ts|config|logs?|backups?)$|(?:^|[._ -])(?:login|session-store|cookies?|key-store|settings|config)(?:[._ -]|$)", RegexOptions.IgnoreCase)) { Skipped++; continue; }
                    if (!ValidPart(part)) { Skipped++; continue; }
                    var name = prefix + part;
                    if (Action == "read" && !Matches(name) && !Value.StartsWith(name + "/", StringComparison.OrdinalIgnoreCase)) continue;
                    entries.Add(part);
                }
                if (Action == "read" && entries.Count > 1) { Error = "Ambiguous path."; return; }
                entries.Sort(StringComparer.Ordinal);
                foreach (string part in entries) {
                    var path = Path.Combine(folder, part);
                    var name = prefix + part;
                    if (name.Length > 200) { Skipped++; continue; }
                    var flags = File.GetAttributes(path);
                    if (flags.HasFlag(FileAttributes.Directory)) {
                        if (depth < 6) Walk(path, name + "/", depth + 1);
                        else Skipped++;
                    } else if (Eligible(part) && (Action != "read" || Matches(name))) {
                        if (Project && Array.Exists(ProjectFiles, file => String.Equals("project/" + file, name, StringComparison.OrdinalIgnoreCase))) continue;
                        Visit(path, name);
                    }
                    else Skipped++;
                    if (Limited || Error != null) break;
                }
            }
        }

        public bool Matches(string name) {
            return String.Equals(name, Value, StringComparison.OrdinalIgnoreCase);
        }

        public void VisitProject(string folder, string name, string[] parts, int index) {
            using (var dir = OpenDirectory(folder)) {
                if (!Verified(dir, folder, true)) {
                    if (Action == "read") Error = "Project folder unavailable or unsafe.";
                    else Skipped++;
                    return;
                }
                var path = Path.Combine(folder, parts[index]);
                if (index + 1 == parts.Length) Visit(path, name);
                else VisitProject(path, name, parts, index + 1);
            }
        }
    }

    static SafeFileHandle OpenDirectory(string path) {
        return CreateFile(path, 0x80, FileShare.Read, IntPtr.Zero, OpenExisting,
                          OpenReparsePoint | BackupSemantics, IntPtr.Zero);
    }

    static object Run(string action, string value, string scope) {
        if (scope == "workspace" && (action == "snapshot" || action == "commit" || action == "recover"))
            return RunEdit(action, value);
        bool full = scope.StartsWith("full-", StringComparison.Ordinal);
        if (full) scope = scope.Substring(5);
        bool project = scope == "project" || scope == "code" || scope == "docs";
        if (!project && scope != "workspace") return new { error = "Unsupported scope." };
        if (action != "list" && action != "read" && action != "search") return new { error = "Unknown workspace action." };
        if (action == "search" && (String.IsNullOrWhiteSpace(value) || value.Length > 100))
            return new { error = "Use a search phrase of 1 to 100 characters." };
        var scan = new Scan { Action = action, Value = value, Project = project, Scope = scope };
        if (project) {
            foreach (string file in ProjectFiles) {
                bool code = file.StartsWith("src/", StringComparison.Ordinal);
                if ((scope == "code" && !code) || (scope == "docs" && code)) continue;
                string name = "project/" + file;
                if (action == "read" && !scan.Matches(name)) continue;
                scan.VisitProject(Environment.CurrentDirectory, name, file.Split('/'), 0);
                if (scan.Limited) break;
            }
            if (full && !scan.Limited && scan.Error == null && scan.Name == null)
                scan.Walk(Environment.CurrentDirectory, "project/", 0);
        } else {
            if (action == "read") {
                string[] parts = value.Split('/');
                if (value.Length > 200 || parts.Length > 7 || !Array.TrueForAll(parts, ValidPart) || !Supported(value))
                    return new { error = "Unsupported workspace path." };
            }
            scan.Walk(Root, "", 0);
        }
        if (scan.Error != null) return new { error = scan.Error };
        if (action == "read") {
            if (scan.Name == null) return new { error = project ? "Outside the approved source list." : "Document not found." };
            return new { name = scan.Name, text = scan.Text };
        }
        return new { results = scan.Results, skipped = scan.Skipped, limited = scan.Limited };
    }

    static void Main(string[] args) {
        Console.OutputEncoding = Utf8;
        Console.InputEncoding = Utf8;
        try {
            var response = Run(args[0], Console.In.ReadToEnd(), args.Length == 2 ? args[1] : "workspace");
            Console.Write(new JavaScriptSerializer().Serialize(response));
        } catch {
            Console.Write("{\"error\":\"Workspace unavailable. Check the folder and file permissions.\"}");
        }
    }
}
