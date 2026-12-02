-- Optional, user-launched setup. Never run by Amble startup or an updater.
-- Vendor installers retain license, administrator approval and installation.
on nodeStatus()
  try
    do shell script "/bin/zsh -lc 'export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH; command -v node >/dev/null && command -v npm >/dev/null'"
    return true
  on error
    return false
  end try
end nodeStatus

on gitStatus()
  try
    -- /usr/bin/git can be a stub on a new Mac. Inspect the selected developer
    -- tools without invoking that stub and accidentally requesting setup.
    do shell script "/bin/zsh -lc 'export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH; g=$(command -v git) || exit 1; if [ \"$g\" = /usr/bin/git ]; then d=$(/usr/bin/xcode-select -p 2>/dev/null) || exit 1; test -x \"$d/usr/bin/git\" || test -x \"$d/Toolchains/XcodeDefault.xctoolchain/usr/bin/git\"; else test -x \"$g\"; fi'"
    return true
  on error
    return false
  end try
end gitStatus

on showStatus()
  set nodeText to "Node.js and npm: setup needed"
  set gitText to "Git: setup needed"
  if my nodeStatus() then set nodeText to "Node.js and npm: available"
  if my gitStatus() then set gitText to "Git: available"
  display dialog nodeText & return & gitText & return & return & "Finish any vendor installer, then check again. Restart Amble after installing tools." with title "Development tools" buttons {"OK"} default button "OK"
end showStatus

on setupNode()
  if my nodeStatus() then
    display dialog "Node.js and npm are already available. Your existing installation has been kept." with title "Node.js and npm" buttons {"OK"} default button "OK"
    return
  end if
  display dialog "Node.js includes npm, which installs the packages your apps need. Recommended for building apps with AI." & return & return & "Open the official download page, choose the LTS macOS Installer (.pkg), and follow its setup. The Node.js installer shows its license and asks for administrator approval. If you already use a Node version manager, keep using it." & return & return & "Return here and choose Check tools after installation." with title "Set up Node.js and npm" buttons {"Not now", "Open download"} default button "Open download" cancel button "Not now"
  do shell script "/usr/bin/open https://nodejs.org/en/download"
end setupNode

on setupGit()
  if my gitStatus() then
    display dialog "Git is already available. Your existing installation has been kept." with title "Git" buttons {"OK"} default button "OK"
    return
  end if
  display dialog "Git tracks project changes and downloads projects from GitHub." & return & return & "Apple's Command Line Tools include Git and common build tools. Continue to open Apple's installer, review its license, and approve the download. Internet is required; this can be a large download." with title "Set up Git" buttons {"Not now", "Open Apple setup"} default button "Open Apple setup" cancel button "Not now"
  try
    do shell script "/usr/bin/xcode-select --install >/dev/null 2>&1"
    display dialog "Finish the Command Line Tools installation in Apple's window, then choose Check tools here. Opening the installer has not verified installation." with title "Finish Apple setup" buttons {"OK"} default button "OK"
  on error
    display dialog "Apple setup could not be opened. It may already be running, or the tools may be unavailable. Finish any open installation and check again, or open Apple's setup guide." & return & return & "TOOL_SETUP_APPLE_UNAVAILABLE" with title "Git setup needs attention" buttons {"Later", "Open guide"} default button "Open guide"
    if button returned of result is "Open guide" then do shell script "/usr/bin/open https://developer.apple.com/documentation/xcode/installing-the-command-line-tools"
  end try
end setupGit

on run
  repeat
    set selectedTool to choose from list {"Node.js with npm (recommended)", "Git and Apple build tools (recommended)", "Check tools"} with title "Set Up Development Tools" with prompt "Optional tools help Amble build and run your apps. Choose one to set it up. You can keep using Amble and return later; existing tools are kept." OK button name "Continue" cancel button name "Done"
    if selectedTool is false then return
    try
      if item 1 of selectedTool is "Node.js with npm (recommended)" then
        my setupNode()
      else if item 1 of selectedTool is "Git and Apple build tools (recommended)" then
        my setupGit()
      else
        my showStatus()
      end if
    on error errorText number errorNumber
      if errorNumber is not -128 then
        display dialog "Tool setup could not finish. Amble and your existing tools are kept. Check your connection and try again later." & return & return & "TOOL_SETUP_FAILED" with title "Setup needs attention" buttons {"OK"} default button "OK"
      end if
    end try
  end repeat
end run
