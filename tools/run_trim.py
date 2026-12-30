import os
import glob
import sys

PADDING = 12


def trim_and_normalize(paths: list[str], padding: int = PADDING):
    from PIL import Image

    imgs = []
    bboxes = []

    print(f"正在读取 {len(paths)} 张图片并分析内容边界...")

    for path in paths:
        img = Image.open(path).convert("RGBA")
        # 保留原始 Alpha 通道，不删除白色像素，避免掏空眼白/白衣/白发
        bbox = img.getbbox()
        imgs.append(img)
        bboxes.append(bbox)
        print(f"  {os.path.basename(path)}: 原始尺寸 {img.size}, 内容区域 {bbox}")

    valid_bboxes = [b for b in bboxes if b]
    if not valid_bboxes:
        print("错误：所有图片均为空白，请检查输入文件。")
        return

    # 统一画布 = 所有帧内容区域的最大宽高 + padding
    max_w = max(b[2] - b[0] for b in valid_bboxes)
    max_h = max(b[3] - b[1] for b in valid_bboxes)
    canvas_w = max_w + padding * 2
    canvas_h = max_h + padding * 2
    print(f"\n统一画布尺寸: {canvas_w} x {canvas_h}（内容区 {max_w}x{max_h} + {padding}px 边距）")

    for img, bbox, path in zip(imgs, bboxes, paths):
        canvas = Image.new("RGBA", (canvas_w, canvas_h), (0, 0, 0, 0))
        if bbox:
            content = img.crop(bbox)
            cw, ch = content.size
            # 水平居中，垂直底对齐（让脚踩在同一基准线上，头部自然往上）
            paste_x = (canvas_w - cw) // 2
            paste_y = canvas_h - ch - padding
            canvas.paste(content, (paste_x, paste_y), content)
        canvas.save(path, "PNG")
        print(f"  已保存: {path}")

    print(f"\n完成！{len(paths)} 张图片已更新。")


def process_group(glob_pattern):
    paths = sorted(glob.glob(glob_pattern))
    if paths:
        print(f"Processing group {glob_pattern}")
        trim_and_normalize(paths, PADDING)


def run_groups_and_remaining(groups, root_dirs):
    for g in groups:
        process_group(g)

    handled = set()
    for g in groups:
        for p in glob.glob(g):
            handled.add(os.path.abspath(p))

    all_pngs = []
    for root_dir in root_dirs:
        all_pngs.extend(glob.glob(f"{root_dir}/**/*.png", recursive=True))

    for p in all_pngs:
        abs_p = os.path.abspath(p)
        if abs_p not in handled:
            print(f"Processing individual file {p}")
            trim_and_normalize([p], PADDING)


def process_skin_directory(skin_dir):
    skin_dir = skin_dir.rstrip('/\\')
    if not os.path.isdir(skin_dir):
        print(f"Error: Target skin directory does not exist: {skin_dir}", file=sys.stderr)
        sys.exit(1)

    skin_groups = [
        f"{skin_dir}/left*.png",
        f"{skin_dir}/right*.png",
        f"{skin_dir}/shenjiu/walk_left*.png",
        f"{skin_dir}/shenjiu/walk_right*.png",
        f"{skin_dir}/yueqi/walk_left*.png",
        f"{skin_dir}/yueqi/walk_right*.png",
    ]
    run_groups_and_remaining(skin_groups, [skin_dir])


if __name__ == "__main__":
    target_dirs = sys.argv[1:]
    if target_dirs:
        for d in target_dirs:
            process_skin_directory(d)
    else:
        # Group by character/direction to unify canvases for animations, but separate them so they maximize screen space
        groups = [
            "src/assets/animal_ears/left*.png",
            "src/assets/animal_ears/right*.png",
            "src/assets/animal_ears/shenjiu/walk_left*.png",
            "src/assets/animal_ears/shenjiu/walk_right*.png",
            "src/assets/animal_ears/yueqi/walk_left*.png",
            "src/assets/animal_ears/yueqi/walk_right*.png",
            "src/assets/school_au/left*.png",
            "src/assets/school_au/right*.png",
            "src/assets/school_au/shenjiu/walk_left*.png",
            "src/assets/school_au/shenjiu/walk_right*.png",
            "src/assets/school_au/yueqi/walk_left*.png",
            "src/assets/school_au/yueqi/walk_right*.png",
        ]
        run_groups_and_remaining(groups, ["src/assets/animal_ears", "src/assets/school_au"])
