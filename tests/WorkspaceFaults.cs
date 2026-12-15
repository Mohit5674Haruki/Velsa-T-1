using System;
using System.IO;

// Compiled only into the disposable test helper.
static partial class WorkspaceReader {
    static partial void Checkpoint(string phase, string path) {
        if (phase != Environment.GetEnvironmentVariable("VELSA_TEST_PHASE")) return;
        if (phase == "during-write") throw new IOException();
        if (phase == "after-commit") Environment.Exit(76);
        if (phase == "before-rename") {
            // Compete with the transaction using an ordinary Windows rename.
            try { File.Move(path, path + ".outside"); }
            catch (IOException) { return; }
            catch (UnauthorizedAccessException) { return; }
            Environment.Exit(77);
        }
    }
}
