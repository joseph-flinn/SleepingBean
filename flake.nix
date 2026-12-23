{
  description = "SleepingBean dev shell";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (s: f nixpkgs.legacyPackages.${s});
    in {
      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = with pkgs; [
            nodejs_24     # matches the Node LTS Expo SDK 58 targets
            go-task       # Taskfile.yml
            watchman      # faster, more reliable Metro file watching
            android-tools # adb: install APKs, logcat, reverse port 8081
          ];
          shellHook = ''
            export PATH="$PWD/node_modules/.bin:$PATH"
            export EXPO_NO_TELEMETRY=1
          '';
        };
      });
    };
}
