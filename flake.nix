{
  description = "nix flakes for cinemadle";

  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs/nixpkgs-26.11";
  };

  outputs = { nixpkgs, ... }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-darwin"
      ];

      forAllSystems = nixpkgs.lib.genAttrs systems;
    in
    {

      formatter = forAllSystems (system: nixpkgs.legacyPackages.${system}.nixpkgs-fmt);

      devShells = forAllSystems (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};

          backendBasePkgs = with pkgs; [ dotnet-sdk_11 ];
          frontendBasePkgs = with pkgs; [ deno ];
          sharedPkgs = with pkgs; [ go-task ];
          backendPkgs = backendBasePkgs ++ sharedPkgs;
          frontendPkgs = frontendBasePkgs ++ sharedPkgs;
          allPkgs = backendBasePkgs ++ frontendBasePkgs ++ sharedPkgs;

        in
        {
          default = pkgs.mkShell { packages = allPkgs; };
          frontend = pkgs.mkShell { packages = frontendPkgs; };
          backend = pkgs.mkShell { packages = backendPkgs; };
        }
      );
    };
}
