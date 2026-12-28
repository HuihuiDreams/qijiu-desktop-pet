#!/bin/bash

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

is_wsl() {
    grep -qi "microsoft\|wsl" /proc/version 2>/dev/null
}

push_origin_main() {
    git push origin main
    local status=$?

    if [ $status -eq 0 ]; then
        return 0
    fi

    if is_wsl && command -v git.exe >/dev/null 2>&1; then
        echo -e "${YELLOW}⚠️ WSL Git 推送失败，正在尝试使用 Windows Git 凭据重试...${NC}"
        git.exe push origin main
        return $?
    fi

    return $status
}

# 检查是否提供了 commit message
if [ -z "$1" ]; then
    echo -e "${RED}错误: 必须提供提交信息 (commit message)。${NC}"
    echo "用法: ./push.sh \"你的提交信息\""
    exit 1
fi

COMMIT_MESSAGE="$1"

CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$CURRENT_BRANCH" != "main" ]; then
    echo -e "${RED}错误: push.sh 只能在 main 分支运行，当前分支为 '${CURRENT_BRANCH}'。${NC}"
    exit 1
fi

# 获取 Git 状态中已修改的文件列表，并检查 CHANGELOG.md 是否在其中
if ! git status --porcelain | grep -qE '^.. CHANGELOG\.md$'; then
    echo -e "${RED}==========================================${NC}"
    echo -e "${RED}❌ 拦截 Push: CHANGELOG.md 尚未更新！${NC}"
    echo -e "${YELLOW}根据项目工作流规范，每次提交必须附带更新日志。${NC}"
    echo -e "${YELLOW}正在为您打开 CHANGELOG.md，请填写后保存并关闭文件，然后再运行此脚本...${NC}"
    echo -e "${RED}==========================================${NC}"

    echo -e "${YELLOW}提示：请在头部 ## [Unreleased] 下添加规范分类的内容（如 Added / Changed / Fixed / Removed / Security）：${NC}"
    echo "## [Unreleased]"
    echo ""
    echo "### Added"
    echo "- "
    echo ""
    echo "### Changed"
    echo "- "
    echo ""
    echo "### Fixed"
    echo "- "
    
    # 跨平台打开文件 (macOS, Linux, Windows)
    open CHANGELOG.md || xdg-open CHANGELOG.md || start CHANGELOG.md
    exit 1
fi

# 如果包含 CHANGELOG.md，则执行正常的提交和上传逻辑
echo -e "${GREEN}✅ 检测到 CHANGELOG.md 已更新。准备提交流程...${NC}"

# 只暂存已跟踪文件的修改。未跟踪文件必须先由调用方显式 git add，
# 避免本机草稿或杂项文件搭车进入公共仓库的提交。
UNTRACKED_FILES=$(git ls-files --others --exclude-standard)
if [ -n "$UNTRACKED_FILES" ]; then
    echo -e "${RED}==========================================${NC}"
    echo -e "${RED}❌ 拦截 Push: 工作区存在未暂存的未跟踪文件：${NC}"
    echo "$UNTRACKED_FILES"
    echo -e "${YELLOW}需要提交的请先 git add <路径>；其余请删除或加入 .gitignore。${NC}"
    echo -e "${RED}==========================================${NC}"
    exit 1
fi
git add -u

# 安全检查：防止将未被忽略的扫描产物或内部工作区误提交（排除受版本控制的 .agents/skills/ 专属规范）
if git diff --cached --name-only --diff-filter=ACMR | grep -E '^(\.codex/|\.agents/|security-scans/)' | grep -v '^\.agents/skills/'; then
    echo -e "${RED}==========================================${NC}"
    echo -e "${RED}❌ 拦截 Push: 暂存区包含内部或扫描产物目录 (.codex / .agents / security-scans)！${NC}"
    echo -e "${YELLOW}已自动为您执行 git reset 取消暂存，请检查并在 .gitignore 排除敏感目录。${NC}"
    echo -e "${RED}==========================================${NC}"
    git reset
    exit 1
fi

if ! git commit -m "$COMMIT_MESSAGE"; then
    echo -e "${RED}❌ Commit 失败，请检查。${NC}"
    exit 1
fi

# 好兆头分支自动同步预检（仅在 main 分支且未显式跳过时执行）
CURRENT_BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ -z "$SKIP_SYNC_CHECK" ] && [ "$CURRENT_BRANCH" = "main" ]; then
    echo -e "${CYAN}🔍 正在执行好兆头分支同步预检 (npm run sync:cp -- --verify)...${NC}"
    INPUT_COMMITS="" AFTER_SHA="" BEFORE_SHA="" TARGET_BRANCH="" SYNC_PUSH=false npm run sync:cp -- --verify
    if [ $? -ne 0 ]; then
        echo -e "${RED}==========================================${NC}"
        echo -e "${RED}❌ 拦截 Push: 该提交向 cp/crowley-aziraphale 同步预检未通过！${NC}"
        echo -e "${YELLOW}已自动撤销刚才的本地提交 (git reset HEAD~1)，工作区修改已保留。${NC}"
        echo -e "${YELLOW}若该改动仅限主分支（无需同步至好兆头），请在 commit message 中附加 [skip-cp]；${NC}"
        echo -e "${YELLOW}若为通用改动，请排查分类规则或在好兆头分支对齐基线后再试。${NC}"
        echo -e "${RED}==========================================${NC}"
        git reset HEAD~1
        exit 1
    fi
fi

echo -e "${CYAN}⬆️ 正在推送到远程仓库 origin main...${NC}"
push_origin_main

if [ $? -eq 0 ]; then
    echo -e "${GREEN}🎉 Push 成功完成！${NC}"
else
    echo -e "${RED}❌ Push 失败，请检查网络或冲突。${NC}"
    exit 1
fi
