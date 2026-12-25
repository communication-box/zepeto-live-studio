// 모듈 상자를 화면 반대쪽(왼쪽·오른쪽)으로 옮긴다.
// 옮긴 자리에 다른 모듈이 있으면 그 모듈도 반대쪽으로 옮겨 자리를 바꾼다. 잠근 상자는 움직이지 않는다.
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const sideOf = (layout, el) => (el.x + el.w / 2 <= layout.width / 2 ? 'left' : 'right');

function moveToSide(layout, module, side) {
  const els = layout.elements.map((e) => ({ ...e }));
  const start = els.find((e) => e.type === 'module' && e.module === module && !e.hidden);
  if (!start) throw new Error('오버레이 편집기에서 이 모듈의 상자를 찾지 못했습니다');
  if (start.locked) throw new Error('오버레이 편집기에서 잠근 상자입니다. 잠금을 푼 뒤 옮기세요');
  if (sideOf(layout, start) === side) return { layout, moved: [], overlap: false };
  const before = layout.elements;
  const at = (e) => els.indexOf(e);
  const others = els.filter((e) => e.type === 'module' && !e.hidden);
  const moved = new Set();
  const queue = [start];
  while (queue.length) {
    const e = queue.shift();
    if (moved.has(e)) continue;
    e.x = Math.max(0, layout.width - e.x - e.w);
    moved.add(e);
    for (const o of others) if (o !== e && !moved.has(o) && !o.locked && hit(e, o) && !hit(before[at(e)], before[at(o)])) queue.push(o);
  }
  const overlap = [...moved].some((e) => others.some((o) => o !== e && hit(e, o) && !hit(before[at(e)], before[at(o)])));
  return { layout: { ...layout, elements: els }, moved: [...moved].map((e) => e.module), overlap };
}

module.exports = { moveToSide, sideOf };
