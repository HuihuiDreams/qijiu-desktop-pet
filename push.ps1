param(
    [Parameter(Mandatory=$true)]
    [string]$commitMessage
)

$currentBranch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($currentBranch -ne "main") {
    Write-Host "Push blocked: push.ps1 must run on 'main', current branch is '$currentBranch'." -ForegroundColor Red
    exit 1
}

# Collect changed files into a single string.
$status = (git status --porcelain) -join "`n"

# Require a changelog entry before committing.
if (-not ($status -match '(?m)^.. CHANGELOG\.md$')) {
    Write-Host "==========================================" -ForegroundColor Red
    Write-Host "Push blocked: CHANGELOG.md has not been updated." -ForegroundColor Red
    Write-Host "Project workflow requires a changelog entry for every commit." -ForegroundColor Yellow
    Write-Host "Update CHANGELOG.md, then run this script again." -ForegroundColor Yellow
    Write-Host "==========================================" -ForegroundColor Red

    # Print a ready-to-copy changelog template.
    Write-Host "Add a section under ## [Unreleased] using standard category headers:" -ForegroundColor Yellow
    Write-Host "## [Unreleased]"
    Write-Host ""
    Write-Host "### Added"
    Write-Host "- "
    Write-Host ""
    Write-Host "### Changed"
    Write-Host "- "
    Write-Host ""
    Write-Host "### Fixed"
    Write-Host "- "
    
    # Open the changelog in the default editor.
    Start-Process "CHANGELOG.md"
    exit 1
}

# CHANGELOG.md is present, so continue with commit and push.
Write-Host "CHANGELOG.md detected. Preparing commit..." -ForegroundColor Green

# Stage tracked changes only. Untracked files must be staged explicitly with git add first,
# so local drafts and stray files never ride along into a commit on the public repository.
$untrackedFiles = git ls-files --others --exclude-standard
if ($untrackedFiles) {
    Write-Host "==========================================" -ForegroundColor Red
    Write-Host "Push blocked: the working tree has untracked files that are not staged:" -ForegroundColor Red
    $untrackedFiles | ForEach-Object { Write-Host $_ }
    Write-Host "Run git add <path> for files that belong in the commit; delete or .gitignore the rest." -ForegroundColor Yellow
    Write-Host "==========================================" -ForegroundColor Red
    exit 1
}
git add -u

# Prevent internal workspaces and scan output from being committed (allowing version-controlled .agents/skills/).
$stagedSensitive = git diff --cached --name-only --diff-filter=ACMR | Where-Object { $_ -match "(^\.codex/|^\.agents/|^security-scans/)" -and $_ -notmatch "^\.agents/skills/" }
if ($stagedSensitive) {
    Write-Host "==========================================" -ForegroundColor Red
    Write-Host "Push blocked: staged files include an internal or scan-output directory." -ForegroundColor Red
    Write-Host "Ran git reset. Review the files and add an appropriate .gitignore rule." -ForegroundColor Yellow
    Write-Host "==========================================" -ForegroundColor Red
    git reset
    exit 1
}

# Windows PowerShell 5.1 pipes text to native programs as ASCII by default, which turns
# Chinese commit messages into '?'. Git reads the message as UTF-8.
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$commitMessage | git commit -F -

if ($LASTEXITCODE -ne 0) {
    Write-Host "Commit failed. Review the Git output above." -ForegroundColor Red
    exit $LASTEXITCODE
}

# Preflight check for Good Omens branch sync (only on main branch unless explicitly skipped).
if (-not $env:SKIP_SYNC_CHECK -and $currentBranch -eq "main") {
    Write-Host "Running Good Omens sync preflight (npm run sync:cp -- --verify)..." -ForegroundColor Cyan
    $npmCmd = if (Get-Command "npm.cmd" -ErrorAction SilentlyContinue) { "npm.cmd" } else { "npm" }
    $origSyncPush = $env:SYNC_PUSH
    $origInputCommits = $env:INPUT_COMMITS
    $origAfterSha = $env:AFTER_SHA
    $origBeforeSha = $env:BEFORE_SHA
    $origTargetBranch = $env:TARGET_BRANCH
    try {
        $env:INPUT_COMMITS = ""
        $env:AFTER_SHA = ""
        $env:BEFORE_SHA = ""
        $env:TARGET_BRANCH = ""
        $env:SYNC_PUSH = "false"
        & $npmCmd run sync:cp -- --verify
    } finally {
        $env:SYNC_PUSH = $origSyncPush
        $env:INPUT_COMMITS = $origInputCommits
        $env:AFTER_SHA = $origAfterSha
        $env:BEFORE_SHA = $origBeforeSha
        $env:TARGET_BRANCH = $origTargetBranch
    }
    if ($LASTEXITCODE -ne 0) {
        Write-Host "==========================================" -ForegroundColor Red
        Write-Host "Push blocked: Sync preflight to cp/crowley-aziraphale failed." -ForegroundColor Red
        Write-Host "Reverted local commit (git reset HEAD~1). Working tree changes preserved." -ForegroundColor Yellow
        Write-Host "If this change is main-only, append [skip-cp] to your commit message." -ForegroundColor Yellow
        Write-Host "==========================================" -ForegroundColor Red
        git reset HEAD~1
        exit 1
    }
}

Write-Host "Pushing to origin main..." -ForegroundColor Cyan
git push origin main

if ($LASTEXITCODE -eq 0) {
    Write-Host "Push completed." -ForegroundColor Green
} else {
    Write-Host "Push failed. Check network connectivity or Git conflicts." -ForegroundColor Red
    exit 1
}

