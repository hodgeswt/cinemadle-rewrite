{
  description = "nix flakes for cinemadle";

  inputs = {
    nixpkgs.url = "github:nixos/nixpkgs/nixpkgs-26.11";
  };

  outputs = { nixpkgs, ... }: let
    system = "x86_64-linux";
    pkgs = import nixpkgs { inherit system; };

    backendPkgs = [
      dotnet-sdk_11
    ];
    
    frontendPkgs = [
      deno
    ];

    sharedPkgs = [
      go-task
    ];
  in {
    devShells.${system}.frontend = pkgs.mkShell {
      packages = [ pkgs.hello ];
      shellHook = ''
        ${pkgs.hello}/bin/hello
      '';
    };
  };
}