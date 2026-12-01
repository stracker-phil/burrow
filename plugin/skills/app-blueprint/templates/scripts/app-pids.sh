# Sourced by scripts that start or stop __App__. `app_pids path/to/__app__` lists the app process ids of
# the release or the debug build, whichever the path names, wherever it runs from: its binary without a
# subcommand (the CLI has one), with or without flags.
app_pids() {
  local bundle='__App__'
  [[ "$1" == *"__App__ (Debug).app/"* ]] && bundle='__App__ \(Debug\)'
  pgrep -f "${bundle}\.app/Contents/MacOS/__app__( -[^ ]+)*$"
}
