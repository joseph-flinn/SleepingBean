# Expo HAS CHANGED

This project is on Expo SDK 58. Read the exact versioned docs at
https://docs.expo.dev/versions/v58.0.0/ before writing any code.

## Environment

- Tooling comes from the Nix devShell in `flake.nix` (Node 24, go-task, watchman, adb). If a command
  is missing, run it as `nix develop -c <command>`.
- There is no device or dev server reachable from the agent sandbox. Verify changes with the checks
  below; for UI changes, ask the user for a device screenshot (`adb exec-out screencap -p >
  shot.png`).

## Verification

- Before calling a task done, run `npm run check` (typecheck, jest, Android bundle export) and
  report the result.
- Faster loop while iterating: `npm run typecheck` and `npx jest <path>`.

## Development 

- When excuting `/opsx:apply`, use a subagent for each of the defined tasks in a tasks.md file.
- After running `/opsx:apply`, run `git add .` 
