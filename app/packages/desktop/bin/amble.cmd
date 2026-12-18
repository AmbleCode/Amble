@echo off
rem The `amble` name for the bundled command line tool, found on the PATH of Amble's own terminals.
rem A direct .cmd chain preserves the exit code; `call` would expand percents a second time.
"%~dp0paseo.cmd" %*
