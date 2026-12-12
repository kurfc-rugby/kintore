#!/usr/bin/env python3
# 「効く筋肉」の図の2枚を作る（2026-12-12・2.31.1）
#   もと：dev/muscle-map/base-1x.webp（ChatGPT で作った前と後ろの体・640×606。灰色の筋肉、白い線と黒い線で区切られている）
#   作るもの（2倍・1280×1212）：
#     muscle-base.webp … 土台を2倍にしたもの（画面ではこの灰色の濃さを残して赤くぬる）
#     muscle-map.png   … どの画素がどの筋肉か（値＝番号×9、255＝筋肉でない）。番号は src/app/17-exdict.js の MUSCLES の順
#   作り方：
#     1) 土台を区画に分ける（1倍）。区切りは白い線（215以上）・黒い線（140以下）・体のふちの うすい黒い線
#     2) 左半分（前の体・後ろの体とも）の区画ごとに筋肉を決める … CELLS（区画の中の1点と筋肉）
#     3) 線のない所で筋肉を分けるのは、なめらかな多角形 … SPLITS
#     4) 右半分は、右の絵の区画に分けて、左を鏡に写した筋肉の多数決で決める（線は右の絵のとおりになる）。
#        左では線で分かれているのに右ではつながっている区画は、画素ごとに鏡の筋肉
#     5) 2倍にして、区画のまわりの線の画素に、近い区画の筋肉をのばす。黒い線の芯・白い線の芯はこえない
#        （となりの区画や体の外に色がはみ出さない）
#   画面のぬり方（17-exdict.js の paintMuscles）：白い線は白いまま、黒い線は黒いまま、そのあいだを赤く
#   使い方：python3 dev/muscle-map-build.py（作る）／ python3 dev/muscle-map-build.py --check（いまのファイルと同じか）
#   要るもの：python3・numpy・scipy・scikit-image・Pillow
import os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from skimage.segmentation import watershed

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(ROOT, 'dev', 'muscle-map', 'base-1x.webp')
OUT_BASE = os.path.join(ROOT, 'muscle-base.webp')
OUT_MAP = os.path.join(ROOT, 'muscle-map.png')

MUS = ['neck', 'traps_u', 'traps_m', 'delt_f', 'delt_s', 'delt_r', 'chest_u', 'chest_l', 'serratus', 'biceps', 'brachialis', 'triceps',
       'forearm_f', 'forearm_e', 'abs', 'obliques', 'lats', 'teres', 'erectors', 'glute_max', 'glute_med', 'hipflex', 'adductors', 'quads', 'hams',
       'calves', 'soleus', 'tibialis']
IX = {k: i for i, k in enumerate(MUS)}
NONE = 28                          # 筋肉でない区画（右の区画を決めるときだけ使う）
SCALE = 2                          # 2倍
AX_F, AX_B, MID = 139, 492, 300    # 鏡の軸（1倍の画素）：前の体 x=139・後ろの体 x=492。x<300 が前の体
T_DARK, T_WHITE = 140, 215         # 1倍：これ以下は黒い線・これ以上は白い線
MIN_CELL, MIN_EDT = 12, 1.0        # 小さい区画・幅が1〜2画素の区画（線のにじみ）は区画にしない
CORE2, WHITE2 = 140, 228           # 2倍：色をのばすとき、これより暗い（黒い線の芯）・明るい（白い線の芯）画素はこえない
FILL_PX = 8                        # 2倍：区画のまわりにのばす歩数（上下左右）

# ---- 左半分の区画ごとの筋肉（区画の中の1点（1倍の座標）→ 筋肉）。ここに無い区画は筋肉でない ----
CELLS = [
    # 前の体
    ((139, 50), 'neck'), ((115, 59), 'neck'), ((100, 55), 'traps_u'),
    ((76, 73), 'delt_f'),                                   # 外側の帯は SPLITS で中部
    ((106, 105), 'chest_l'),                                # 上は SPLITS で上部
    ((80, 137), 'lats'),                                    # わきの下の三角（大胸筋の下・腕の内側の線の右）
    ((81, 149), 'serratus'), ((97, 148), 'serratus'), ((81, 161), 'serratus'), ((97, 167), 'serratus'), ((96, 188), 'serratus'),
    ((128, 145), 'abs'), ((127, 169), 'abs'), ((124, 195), 'abs'), ((125, 222), 'abs'),
    ((97, 221), 'obliques'),
    ((51, 147), 'biceps'),
    ((33, 143), 'triceps'),                                 # 上腕の外側の帯（下は SPLITS で上腕筋）
    ((67, 153), 'triceps'), ((56, 180), 'triceps'),         # 上腕の内側の細い帯（上腕二頭筋の白い線の外）
    ((24, 210), 'forearm_e'), ((41, 220), 'forearm_f'),
    ((84, 259), 'hipflex'),                                 # 腰の外（大腿筋膜張筋）
    ((122, 297), 'adductors'),                              # 内もも（上は SPLITS で腸腰筋のあたり）
    ((96, 315), 'quads'), ((81, 383), 'quads'), ((112, 376), 'quads'),
    ((80, 488), 'tibialis'),
    ((108, 486), 'calves'),                                 # すねの内側のふくらみ（下の長い帯は SPLITS でヒラメ筋）
    # 後ろの体
    ((472, 22), 'neck'),
    ((477, 91), 'traps_m'),                                 # 首から肩の上は SPLITS で上部
    ((421, 85), 'delt_r'),                                  # 外側の山は SPLITS で中部
    ((447, 100), 'teres'),
    ((408, 127), 'triceps'), ((390, 176), 'triceps'), ((409, 181), 'triceps'),
    ((375, 208), 'forearm_e'), ((392, 221), 'forearm_e'),
    ((460, 168), 'lats'),
    ((446, 216), 'obliques'),
    ((480, 232), 'erectors'),
    ((461, 284), 'glute_max'),                              # 上の帯は SPLITS で中殿筋
    ((426, 285), 'glute_med'),                              # 腰の外の細い帯（中殿筋の帯の続き）
    ((427, 325), 'quads'),                                  # ももの外の帯
    ((470, 331), 'hams'), ((447, 354), 'hams'), ((450, 429), 'hams'),
    ((482, 319), 'adductors'),                              # 内ももの いちばん内側の帯
    ((438, 506), 'calves'), ((463, 503), 'calves'),
    ((439, 536), 'soleus'), ((457, 536), 'soleus'),
]
# ---- 線のない所で分ける：区画（中の1点）の「筋肉A」の画素のうち、多角形（1倍の座標）の中を「筋肉B」に。右は鏡に写して同じに ----
SPLITS = [
    ((76, 73), 'delt_f', 'delt_s', [(74, 54), (74, 62), (70, 68), (66, 72), (61, 77), (57, 84), (53, 91), (50, 97), (48, 103), (47, 108), (46, 115),
                                    (45, 124), (26, 124), (26, 54)]),                               # 前の三角筋：外側の帯（白い細い線の外）
    ((106, 105), 'chest_l', 'chest_u', [(141, 58), (141, 88), (125, 86), (110, 87), (95, 90), (80, 95), (66, 101), (54, 109), (38, 109), (38, 58)]),  # 大胸筋：胸骨から わきの下へ
    ((33, 143), 'triceps', 'brachialis', [(0, 166), (70, 160), (70, 240), (0, 240)]),            # 上腕の外側の帯：ひじ側
    ((122, 297), 'adductors', 'hipflex', [(92, 240), (146, 240), (146, 278), (92, 290)]),         # 内ももの帯：足の付け根
    ((108, 486), 'calves', 'soleus', [(84, 440), (108, 452), (104, 465), (101, 480), (102, 495), (104, 507), (110, 520), (118, 528), (132, 532),
                                      (132, 602), (84, 602)]),                                     # すねの内側：下の長い帯
    ((477, 91), 'traps_m', 'traps_u', [(493, 0), (493, 46), (487, 48), (484, 52), (480, 62), (470, 72), (460, 75), (440, 78), (418, 76), (418, 0)]),  # 僧帽筋：白い「く」の字より上
    ((421, 85), 'delt_r', 'delt_s', [(447, 52), (445, 66), (436, 71), (430, 72), (423, 74), (417, 78), (412, 82), (410, 84), (408, 86), (406, 88), (405, 90),
                                     (404, 92), (402, 96), (400, 100), (398, 104), (397, 108), (397, 113), (397, 122), (368, 126), (368, 52)]),  # 後ろの三角筋：外側の山
    ((461, 284), 'glute_max', 'glute_med', [(418, 222), (496, 222), (496, 244), (472, 246), (460, 248), (450, 252), (445, 257), (440, 262), (434, 270),
                                            (430, 280), (418, 286)]),                              # お尻の上の帯
]
# ---- 色をのばさない所（左半分。右は鏡に写す） ----
NO_FILL = [
    [(0, 251), (46, 251), (46, 360), (0, 360)],          # 前の手
    [(330, 252), (387, 252), (387, 360), (330, 360)],    # 後ろの手
    [(0, 592), (330, 592), (330, 606), (0, 606)],        # 足（前）
    [(330, 592), (640, 592), (640, 606), (330, 606)],    # 足（後ろ）
    [(60, 428), (134, 428), (134, 449), (60, 449)],      # 前のひざ
]


def axis_of(x):
    return AX_F if x < MID else AX_B


def mirror_pts(pts):
    ax = axis_of(sum(p[0] for p in pts) / len(pts))
    return [(2 * ax - x, y) for x, y in pts]


def poly_mask(shape, pts):
    im = Image.new('L', (shape[1], shape[0]), 0)
    ImageDraw.Draw(im).polygon([(x * SCALE + SCALE / 2 - .5, y * SCALE + SCALE / 2 - .5) for x, y in pts], fill=1)
    return np.array(im, bool)


def up(a):
    return np.kron(a, np.ones((SCALE, SCALE), a.dtype))


def valley(b, size, thr):
    """まわりより暗い細い線の真ん中（どれかの向きで両どなりより暗く、まわりを閉じた絵より thr 以上暗い画素）"""
    bth = ndi.grey_closing(b, size=(size, size)) - b
    v = np.zeros(b.shape, bool)
    p = np.pad(b, 1, mode='edge')
    H, W = b.shape
    for dy, dx in [(0, 1), (1, 0), (1, 1), (1, -1)]:
        n1 = p[1 + dy:1 + dy + H, 1 + dx:1 + dx + W]
        n2 = p[1 - dy:1 - dy + H, 1 - dx:1 - dx + W]
        v |= (b <= n1) & (b <= n2) & ((b < n1) | (b < n2))
    return v & (bth > thr)


def outline_zone(b, light, grow):
    """体の外の白から grow 画素以内（体のふちの線のあたり）。頭と足は絵の上と下の端で切れているので、端の行で左右の線のあいだを閉じる"""
    bb = b.copy()
    for r in (0, -1):
        d = np.nonzero(bb[r] < 200)[0]
        runs = np.split(d, np.nonzero(np.diff(d) > b.shape[1] // 40)[0] + 1) if len(d) else []
        for i in range(0, len(runs) - 1, 2):
            bb[r, runs[i][0]:runs[i + 1][-1] + 1] = 0
    lab, _ = ndi.label(bb > light)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    return ndi.binary_dilation(np.isin(lab, edge[edge > 0]), iterations=grow)


def cells_1x(b):
    dark = (b <= T_DARK) | (valley(b, 5, 25) & outline_zone(b, 235, 4))
    lab, n = ndi.label(~dark & (b < T_WHITE))
    ids = np.arange(1, n + 1)
    keep = np.zeros(n + 1, bool)
    keep[1:] = ndi.sum(np.ones(b.shape), lab, ids) >= MIN_CELL
    lab = np.where(keep[lab], lab, 0)
    E = ndi.distance_transform_edt(np.pad(lab > 0, 1))[1:-1, 1:-1]
    mx = np.zeros(n + 1); mx[1:] = ndi.maximum(E, lab, ids)
    keep &= mx > MIN_EDT
    return np.where(keep[lab], lab, 0)


def cell_at(L, x, y):
    if L[y, x] > 0: return int(L[y, x])
    for r in (1, 2, 3):
        v = L[max(0, y - r):y + r + 1, max(0, x - r):x + r + 1]
        v = v[v > 0]
        if len(v): return int(np.bincount(v).argmax())
    raise SystemExit('区画が見つからない：%d,%d（土台の絵が変わった？）' % (x, y))


def build():
    base1 = Image.open(SRC).convert('RGB')
    b1 = np.array(base1.convert('L')).astype(float)
    H1, W1 = b1.shape
    base2 = base1.resize((W1 * SCALE, H1 * SCALE), Image.LANCZOS)
    b2 = np.array(base2.convert('L')).astype(float)
    H2, W2 = b2.shape
    L = cells_1x(b1)
    ids = [int(c) for c in np.unique(L) if c > 0]
    X1 = np.arange(W1)[None, :].repeat(H1, 0)
    # 左の区画（画素の3割以上が軸から左）と右の区画
    left_share = {}
    for c in ids:
        xs = X1[L == c]
        left_share[c] = (xs <= axis_of(xs.mean())).mean()
    lut = np.full(L.max() + 1, 255, np.int32)
    seen = {}
    for (x, y), k in CELLS:
        c = cell_at(L, x, y)
        if c in seen: raise SystemExit('同じ区画に2つの点：%s と %s' % (seen[c], (x, y)))
        if left_share[c] < 0.3: raise SystemExit('右の区画を指している：%d,%d' % (x, y))
        seen[c] = (x, y); lut[c] = IX[k]
    # 右の区画：左を鏡に写した筋肉の多数決。左で線だった画素は、2画素以内のいちばん近い左の区画の筋肉に
    lab1 = np.full(L.shape, 255, np.int32)
    for c in ids:
        if left_share[c] >= 0.3: lab1[L == c] = lut[c] if lut[c] < 255 else NONE
    known = lab1 < 255
    d, (iy, ix) = ndi.distance_transform_edt(~known, return_indices=True)
    lab1 = np.where(~known & (d <= 2), lab1[iy, ix], lab1)
    pix = {}                 # 左では2つ以上に分かれている右の区画：画素ごとに鏡の筋肉
    for c in ids:
        if left_share[c] >= 0.3: continue
        yy, xx = np.nonzero(L == c)
        mx = 2 * axis_of(xx.mean()) - xx
        ok = (mx >= 0) & (mx < W1)
        v = np.full(len(yy), 255, np.int32)
        v[ok] = lab1[yy[ok], mx[ok]]
        cnt = np.bincount(v[v < 255], minlength=NONE + 1)
        if not cnt.sum(): continue
        top = int(cnt.argmax())
        lut[c] = top if top < NONE else 255
        # ほかの筋肉が、ふちの細い線（鏡のずれ）でなく、左の区画の半分以上がこの区画に入っていれば、画素ごとに
        q = np.full(len(yy), 0, np.int64)
        q[ok] = L[yy[ok], mx[ok]]
        big = []
        for l in np.nonzero(cnt)[0]:
            if l == top: continue
            for qc in np.unique(q[(v == l) & (q > 0)]):
                if left_share.get(int(qc), 0) >= 0.3 and ((q == qc).sum() >= 0.5 * (L == qc).sum()):
                    big.append(int(l)); break
        if big:
            keep = np.isin(v, [top] + big)
            v = np.where(keep, v, 255)
            pix[c] = (yy, xx, v)
    # 2倍
    L2 = up(L)
    lab = np.where(L2 > 0, lut[L2], 255)
    for c, (yy, xx, v) in pix.items():
        kn = v < 255
        sub = np.full(L.shape, -1, np.int32)
        sub[yy[kn], xx[kn]] = v[kn]
        _, (jy, jx) = ndi.distance_transform_edt(sub < 0, return_indices=True)   # 鏡で分からない画素は、同じ区画の近い画素の筋肉
        full = sub[jy, jx]
        m2 = L2 == c
        f2 = up(np.where(full == NONE, 255, full))
        lab[m2] = f2[m2]
    for (x, y), a, k, pts in SPLITS:
        for p, q in ((pts, (x, y)), (mirror_pts(pts), (2 * axis_of(x) - x, y))):
            c = cell_at(L, *q)
            lab[(L2 == c) & (lab == IX[a]) & poly_mask(lab.shape, p)] = IX[k]
    # 線の画素に、近い区画の筋肉をのばす（黒い線の芯・白い線の芯・体のふちの うすい黒い線はこえない）
    nofill = np.zeros((H2, W2), bool)
    for pts in NO_FILL:
        nofill |= poly_mask(lab.shape, pts) | poly_mask(lab.shape, mirror_pts(pts))
    cellpx = L2 > 0
    barrier = valley(b2, 9, 25) & outline_zone(b2, 235, 8)
    passable = (b2 >= CORE2) & (b2 <= WHITE2) & ~barrier
    reached = cellpx.copy()
    gd = np.zeros((H2, W2), np.int32)
    st = ndi.generate_binary_structure(2, 1)
    for it in range(1, FILL_PX + 1):
        nb = ndi.binary_dilation(reached, st) & passable & ~reached
        gd[nb] = it
        reached |= nb
    ws = watershed(gd, markers=np.where(cellpx, L2, 0), mask=reached)
    grow = (~cellpx) & (ws > 0) & ~nofill
    new = np.where(grow, lut[ws], lab)
    for c in ids:            # 筋肉が2つ以上ある区画は、その区画の いちばん近い画素の筋肉
        m = L2 == c
        if len(np.unique(lab[m])) < 2: continue
        g = grow & (ws == c)
        if not g.any(): continue
        _, (iy, ix) = ndi.distance_transform_edt(~m, return_indices=True)
        new[g] = lab[iy[g], ix[g]]
    out = np.where(new < 255, new * 9, 255).astype(np.uint8)
    return base2, out


def main():
    base2, out = build()
    if '--check' in sys.argv:
        cur = np.array(Image.open(OUT_MAP))
        same = cur.shape == out.shape and (cur == out).all()
        cb = np.array(Image.open(OUT_BASE).convert('L')).astype(int)
        nb = np.array(base2.convert('L')).astype(int)
        close = cb.shape == nb.shape and np.abs(cb - nb).mean() < 2
        print('muscle-map.png', 'OK' if same else 'ちがう', '／ muscle-base.webp', 'OK' if close else 'ちがう')
        sys.exit(0 if same and close else 1)
    Image.fromarray(out, 'L').save(OUT_MAP, optimize=True)
    base2.save(OUT_BASE, quality=92, method=6)
    counts = {MUS[i]: int((out == i * 9).sum()) for i in range(28)}
    print('作った：', out.shape[1], '×', out.shape[0], '筋肉の画素', int((out < 255).sum()))
    print(counts)


if __name__ == '__main__':
    main()
