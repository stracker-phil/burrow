# Sourced by scripts that start or stop __App__. `app_pids path/to/__app__` lists the app process ids of
# the release or the debug build, whichever the path names, wherever it runs from: a process started by the
# bundle's binary path, with any flags or arguments (a first `show <day>` becomes the app), except the CLI
# client subcommands in `clients`, which ask the running app and never become it.
app_pids() {
  local bundle='__App__'
  [[ "$1" == *"__App__ (Debug).app/"* ]] && bundle='__App__ \(Debug\)'
  local clients='status|quit|eval|dev'
  pgrep -lf "^/.*/${bundle}\.app/Contents/MacOS/__app__( |$)" \
    | grep -vE "/__app__( -[^ ]+)* (${clients})( |$)" | cut -d' ' -f1 | grep .
}
