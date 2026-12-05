#!/usr/bin/env node
// Runs the Android Gradle wrapper with the arguments given on the command line.
//
// The wrapper is `gradlew.bat` on Windows and `gradlew` everywhere else, and npm runs package
// scripts through cmd.exe on Windows, where "./gradlew" is not an executable. Going through this
// launcher keeps `npm run android:build:debug`, `android:build:release` and `android:test`
// working on every platform.
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const androidDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'android');
const isWindows = process.platform === 'win32';
const wrapper = join(androidDir, isWindows ? 'gradlew.bat' : 'gradlew');

const child = spawn(wrapper, process.argv.slice(2), {
  cwd: androidDir,
  stdio: 'inherit',
  // .bat files have to go through the shell on Windows.
  shell: isWindows,
});

child.on('error', (error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});

child.on('exit', (code) => {
  process.exit(code ?? 1);
});
