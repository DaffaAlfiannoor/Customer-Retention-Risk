"""Generate a portfolio cover image for Gymnasyum Pulse (1600x900)."""
import math
import os
from PIL import Image, ImageDraw, ImageFont

W, H = 1600, 900
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "portfolio-cover-gymnasyum-pulse.png")

NAVY = (23, 36, 58)        # #17243A
NAVY_DARK = (13, 22, 38)
CREAM = (250, 249, 244)
WHITE = (255, 255, 255)
LIME = (200, 241, 105)     # #C8F169
LIME_DARK = (52, 71, 30)
CORAL = (240, 122, 98)     # #F07A62
CORAL_BG = (252, 230, 225)
LAV = (230, 224, 244)      # #E6E0F4
INK = (27, 36, 52)
MUTED = (122, 133, 150)
LIGHT_TXT = (199, 210, 224)
CARD_BG = (244, 246, 238)


def font(size, bold=False, light=False):
    candidates = []
    if bold:
        candidates += [r"C:\Windows\Fonts\seguisb.ttf", r"C:\Windows\Fonts\segoeuib.ttf",
                       r"C:\Windows\Fonts\arialbd.ttf"]
    elif light:
        candidates += [r"C:\Windows\Fonts\segoeuil.ttf", r"C:\Windows\Fonts\arial.ttf"]
    else:
        candidates += [r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"]
    for p in candidates:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def wrap(draw, text, fnt, max_w):
    words, lines, cur = text.split(), [], ""
    for w in words:
        trial = f"{cur} {w}".strip()
        if draw.textlength(trial, font=fnt) <= max_w:
            cur = trial
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def rrect(draw, box, r, **kw):
    draw.rounded_rectangle(box, radius=r, **kw)


def pill(draw, x, y, text, fnt, fg, bg=None, outline=None, pad_x=16, pad_y=8):
    tw = draw.textlength(text, font=fnt)
    rrect(draw, [x, y, x + tw + pad_x * 2, y + fnt.size + pad_y * 2], (fnt.size + pad_y * 2) // 2,
          fill=bg, outline=outline, width=2 if outline else 1)
    draw.text((x + pad_x, y + pad_y - 1), text, font=fnt, fill=fg)
    return x + tw + pad_x * 2


def sparkline(draw, x, y, w, h, points, color, width=3, dashed=False):
    pts = []
    mn, mx = min(points), max(points)
    rng = (mx - mn) or 1
    for i, v in enumerate(points):
        px = x + (i / (len(points) - 1)) * w
        py = y + h - ((v - mn) / rng) * (h - 4) - 2
        pts.append((px, py))
    if dashed:
        for a, b in zip(pts, pts[1:]):
            seg = max(1, int(math.dist(a, b) // 6))
            for s in range(seg):
                if s % 2 == 0:
                    p1 = (a[0] + (b[0] - a[0]) * s / seg, a[1] + (b[1] - a[1]) * s / seg)
                    p2 = (a[0] + (b[0] - a[0]) * (s + 1) / seg, a[1] + (b[1] - a[1]) * (s + 1) / seg)
                    draw.line([p1, p2], fill=color, width=width)
    else:
        draw.line(pts, fill=color, width=width, joint="curve")
    return pts


def main():
    # ---- background: vertical gradient navy ----
    img = Image.new("RGB", (W, H), NAVY)
    px = img.load()
    for y in range(H):
        t = y / H
        c = tuple(int(NAVY[i] + (NAVY_DARK[i] - NAVY[i]) * t) for i in range(3))
        for x in range(0, W, 4):
            for dx in range(4):
                if x + dx < W:
                    px[x + dx, y] = c
    d = ImageDraw.Draw(img, "RGBA")

    # decorative rings / dots
    d.ellipse([1330, -260, 1850, 260], outline=(200, 241, 105, 70), width=3)
    d.ellipse([1390, -200, 1790, 200], outline=(240, 122, 98, 60), width=2)
    for r in range(3):
        for c in range(5):
            x, y = 1470 + c * 22, 824 + r * 22
            d.ellipse([x, y, x + 5, y + 5], fill=(199, 210, 224, 80))

    # ================= LEFT: headline =================
    x0 = 84
    pill(d, x0, 118, "ML  +  WEB DASHBOARD", font(15, bold=True), NAVY, bg=LIME, pad_x=18, pad_y=9)
    d.text((x0, 186), "Gymnasyum", font=font(92, bold=True), fill=WHITE)
    d.text((x0, 282), "Pulse", font=font(92, bold=True), fill=LIME)
    d.text((x0 + 252, 358), ".", font=font(92, bold=True), fill=CORAL)

    sub = font(27, light=True)
    sub_text = ("Prediksi risiko churn member gym dari pola latihan — "
                "biar admin follow-up ke orang yang tepat, bukan tebak-tebakan.")
    y = 412
    for line in wrap(d, sub_text, sub, 600):
        d.text((x0, y), line, font=sub, fill=LIGHT_TXT)
        y += 40

    # mini stats
    y += 14
    stats = [("3.000", "member dipantau"), ("3 tier", "risiko: Active → At risk"),
             ("935", "skor ≥75% (At risk)")]
    sx = x0
    for big, small in stats:
        d.text((sx, y), big, font=font(34, bold=True), fill=WHITE)
        d.text((sx, y + 42), small, font=font(16), fill=MUTED)
        sx += 205

    # tech pills
    y += 116
    tx = x0
    for t in ["Logistic Regression", "React + TypeScript", "Express API · SQLite"]:
        tx = pill(d, tx, y, t, font(16), LIGHT_TXT, outline=(199, 210, 224)) + 12

    y += 64
    d.text((x0, y), "Model: 20 fitur  ·  PR-AUC 0.828  ·  Recall 0.806",
           font=font(18, bold=True), fill=LIME)
    d.text((x0, y + 30), "8 aturan sinyal jadi bukti pendukung keputusan admin.",
           font=font(16), fill=MUTED)

    # ================= RIGHT: dashboard mockup =================
    bx0, by0, bx1, by1 = 748, 92, 1524, 772
    # shadow layers
    rrect(d, [bx0 + 18, by0 + 24, bx1 + 18, by1 + 24], 30, fill=(0, 0, 0, 70))
    rrect(d, [bx0 + 8, by0 + 10, bx1 + 8, by1 + 10], 30, fill=(0, 0, 0, 55))
    rrect(d, [bx0, by0, bx1, by1], 30, fill=CREAM)

    pad = 30
    cx0, cx1 = bx0 + pad, bx1 - pad

    # header
    rrect(d, [cx0, by0 + 24, cx0 + 44, by0 + 68], 12, fill=NAVY)
    d.text((cx0 + 13, by0 + 31), "g", font=font(28, bold=True), fill=LIME)
    d.text((cx0 + 58, by0 + 33), "gymnasyum", font=font(24, bold=True), fill=INK)
    d.text((cx0 + 58 + d.textlength("gymnasyum", font=font(24, bold=True)), by0 + 33),
           ".", font=font(24, bold=True), fill=CORAL)
    d.text((cx0 + 58, by0 + 62), "STUDIO PULSE — ADMIN VIEW", font=font(12, bold=True), fill=MUTED)
    # bell dot
    d.ellipse([cx1 - 38, by0 + 30, cx1 - 10, by0 + 58], fill=CORAL)
    d.ellipse([cx1 - 31, by0 + 37, cx1 - 17, by0 + 51], fill=WHITE)

    # KPI row
    ky = by0 + 100
    kw = (cx1 - cx0 - 24) // 3
    kpis = [
        ("CUSTOMERS TRACKED", "3.000", "at the cutoff", NAVY, WHITE, LIGHT_TXT),
        ("NEED ATTENTION", "2.123", "935 at risk · 1.188 watch", WHITE, INK, MUTED),
        ("HEALTHY RHYTHM", "29%", "877 below 50%", LAV, INK, (110, 100, 140)),
    ]
    for i, (label, val, note, bg, fg, subc) in enumerate(kpis):
        kx = cx0 + i * (kw + 12)
        rrect(d, [kx, ky, kx + kw, ky + 96], 16, fill=bg)
        d.text((kx + 16, ky + 12), label, font=font(11, bold=True), fill=subc)
        d.text((kx + 16, ky + 30), val, font=font(34, bold=True), fill=fg)
        d.text((kx + 16, ky + 72), note, font=font(13), fill=subc)

    # attention queue
    qy = ky + 116
    d.text((cx0, qy), "Attention queue", font=font(21, bold=True), fill=INK)
    d.text((cx1 - d.textlength("2.123 in queue", font=font(14)), qy + 5),
           "2.123 in queue", font=font(14, bold=True), fill=MUTED)
    rows = [
        ("944", "CUST-00944", "Quarterly · COACH-003", "At risk", "94%",
         CORAL, CORAL_BG, CORAL, [88, 80, 74, 61, 52, 42]),
        ("872", "CUST-00872", "Monthly · COACH-001", "Need attention", "87%",
         LIME, (238, 247, 214), LIME_DARK, [90, 84, 70, 66, 58, 51]),
        ("811", "CUST-00811", "Annual · COACH-007", "At risk", "81%",
         CORAL, CORAL_BG, CORAL, [75, 72, 60, 55, 44, 38]),
    ]
    ry = qy + 36
    for num, cid, meta, tier, score, avc, badge_bg, badge_fg, trend in rows:
        rrect(d, [cx0, ry, cx1, ry + 62], 14, fill=WHITE, outline=(228, 229, 220), width=1)
        d.ellipse([cx0 + 14, ry + 11, cx0 + 54, ry + 51], fill=avc)
        tf = font(16, bold=True)
        tw = d.textlength(num, font=tf)
        d.text((cx0 + 34 - tw / 2, ry + 21), num, font=tf,
               fill=NAVY if avc == LIME else WHITE)
        tx = cx0 + 68
        d.text((tx, ry + 8), cid, font=font(18, bold=True), fill=INK)
        d.text((tx, ry + 33), meta, font=font(13), fill=MUTED)
        # tier badge
        bf = font(13, bold=True)
        bw = d.textlength(tier, font=bf) + 24
        bx = cx0 + 330
        rrect(d, [bx, ry + 18, bx + bw, ry + 44], 13, fill=badge_bg)
        d.ellipse([bx + 10, ry + 27, bx + 19, ry + 36], fill=badge_fg)
        d.text((bx + 24, ry + 23), tier, font=bf, fill=badge_fg)
        # score + trend
        sf = font(20, bold=True)
        d.text((cx1 - 168, ry + 10), score, font=sf, fill=INK)
        d.text((cx1 - 168, ry + 38), "model score", font=font(11), fill=MUTED)
        sparkline(d, cx1 - 92, ry + 16, 72, 30, trend, CORAL if tier == "At risk" else INK, width=3)
        ry += 74

    # activity pulse chart
    cy = ry + 6
    ch = 138
    rrect(d, [cx0, cy, cx1, cy + ch], 16, fill=CARD_BG)
    d.text((cx0 + 18, cy + 12), "Activity pulse", font=font(17, bold=True), fill=INK)
    d.text((cx0 + 18, cy + 34), "Attendance vs reschedules — last 6 weeks",
           font=font(12), fill=MUTED)
    d.text((cx1 - 96, cy + 12), "Attendance", font=font(12, bold=True), fill=MUTED)
    chart_x0, chart_x1 = cx0 + 24, cx1 - 24
    chart_y0, chart_y1 = cy + 60, cy + ch - 22
    for i in range(4):
        gy = chart_y0 + i * (chart_y1 - chart_y0) / 3
        d.line([(chart_x0, gy), (chart_x1, gy)], fill=(214, 219, 205), width=1)
    att = [96, 92, 88, 81, 74, 69]
    res = [22, 30, 38, 52, 63, 78]
    sparkline(d, chart_x0, chart_y0, chart_x1 - chart_x0, chart_y1 - chart_y0, att, NAVY, width=4)
    sparkline(d, chart_x0, chart_y0, chart_x1 - chart_x0, chart_y1 - chart_y0, res, CORAL, width=3, dashed=True)
    labels = ["W1", "W2", "W3", "W4", "W5", "W6"]
    for i, lab in enumerate(labels):
        lx = chart_x0 + i * (chart_x1 - chart_x0) / 5
        d.text((lx - 11, chart_y1 + 4), lab, font=font(11), fill=MUTED)

    # footer strip inside card: model score bar + button
    fy = cy + ch + 12
    d.text((cx0, fy), "Model follow-up likelihood", font=font(15, bold=True), fill=INK)
    pf = font(17, bold=True)
    d.text((cx0 + 235, fy), "94%", font=pf, fill=CORAL)
    d.text((cx0, fy + 22), "6 of 8 rules fired · attendance 42% · last visit 12d ago",
           font=font(13), fill=MUTED)
    rrect(d, [cx0, fy + 44, cx0 + 430, fy + 54], 5, fill=(232, 230, 220))
    rrect(d, [cx0, fy + 44, cx0 + 430 * 0.94, fy + 54], 5, fill=CORAL)
    btn_f = font(15, bold=True)
    btn_t = "Generate follow-up"
    bw = d.textlength(btn_t, font=btn_f) + 36
    btn_y = by1 - 58
    rrect(d, [cx1 - bw, btn_y, cx1, btn_y + 36], 18, fill=LIME)
    d.text((cx1 - bw + 18, btn_y + 9), btn_t, font=btn_f, fill=NAVY)

    img.save(OUT)
    print("saved", OUT, img.size)


if __name__ == "__main__":
    main()
