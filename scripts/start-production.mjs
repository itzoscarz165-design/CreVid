// Keep `npm start` cross-platform: POSIX shell assignments do not work in cmd.exe/PowerShell.
process.env.NODE_ENV = "production";
await import("../server/index.ts");
