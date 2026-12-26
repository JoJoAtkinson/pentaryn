/**
 * Pentaryn Movement — eyes: what the players see, asked on a GM's page, which sees more. Foundry's own sight and its own test,
 * from each of their tokens in turn; nothing of it is drawn, and this page's own sight is as it was.
 */

/** What one token (`eye`) sees of these: a Set. A page without this map cannot tell: nothing. */
function seenFrom(eye, docs) {
  const { effects, visibility, scene } = canvas, token = eye.object, was = effects?.visionSources, out = new Set();
  if (!token || scene !== eye.parent || eye._source.level !== canvas.level?.id) return out;
  const source = new CONFIG.Canvas.visionSourceClass({ sourceId: token.sourceId, object: token });
  effects.visionSources = new foundry.utils.Collection();
  try {
    Object.assign(source.blinded, token._getVisionBlindedStates());
    source.initialize(token._getVisionSourceData());
    source.add();
    for (const d of docs) {
      if (!d.object) continue;
      const { detectionFilter } = d.object;
      if (d === eye || visibility.testVisibility(d.getVisibilityTestPoints(), { tolerance: 0, object: d.object })) out.add(d);
      d.object.detectionFilter = detectionFilter;
    }
    source.destroy();
  } finally { effects.visionSources = was; }
  return out;
}

/**
 * May a step of this token be seen to be one out of that one? (doc, other) → is there somebody among the players' tokens on this floor who sees the other,
 * and nobody who sees the first and not the other. Worked out at the first question and good for that one look only; a page that has not this floor drawn, with tokens of theirs there, answers no. With none of theirs there, or on a map without token vision, all is seen.
 */
export function playersSee(scene, level) {
  const here = [...scene.tokens].filter(t => t._source.level === level), eyes = scene.tokenVision ? here.filter(t => t.hasPlayerOwner && !t.hidden && t.sight.enabled) : [];
  if (!eyes.length) return () => true;
  let sights = null;
  return (doc, other) => { sights ??= eyes.map(e => seenFrom(e, here)); return sights.some(s => s.has(other)) && sights.every(s => s.has(other) || !s.has(doc)); };
}
