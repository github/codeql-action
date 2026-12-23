#!/bin/bash
set -exo pipefail

gcc -o main main.c

# C# is broken on macOS runner images with dotnet 11.0.101, so we temporarily exclude it
if [[ "$OSTYPE" != "darwin"* ]]; then
    dotnet build -p:UseSharedCompilation=false
fi

javac Main.java

go build main.go

# Not all platforms support Swift
if [[ "$OSTYPE" == "darwin"* ]]; then
    echo "Compiling Swift"
    swift build
fi

kotlinc main.kt
