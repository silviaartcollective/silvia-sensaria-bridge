import test from 'node:test';
import assert from 'node:assert/strict';
import { generateEtsySeo, pickReplacementModel, DEFAULT_AI_SEO_INSTRUCTIONS } from '../src/ai-seo.mjs';

test('pickReplacementModel: newest mini, skipping snapshots and variants', () => {
  const ids = ['gpt-5-mini', 'gpt-5.1-mini', 'gpt-5.2-mini-2026-01-01', 'gpt-5.2-mini', 'gpt-4o-mini', 'gpt-5.2', 'gpt-realtime-mini', 'o4-mini'];
  assert.equal(pickReplacementModel(ids, 'gpt-5-mini'), 'gpt-5.2-mini');
  assert.equal(pickReplacementModel(['gpt-5', 'gpt-5.1', 'whisper-1'], 'gpt-5-mini'), 'gpt-5.1');
  assert.equal(pickReplacementModel(['whisper-1'], 'gpt-5-mini'), '');
});

const seo = { title: 'Moody Seascape Wall Art: Charcoal Grey Textured Minimalist Style', description: 'A calm seascape.',
  tags: ['moody seascape', 'charcoal wall art', 'grey ocean print', 'minimalist art', 'coastal decor', 'textured art', 'sea painting',
    'neutral wall art', 'beige wall decor', 'calm wall art', 'ocean art print', 'modern seascape', 'living room art'],
  style: 'Minimalist', shop_section: 'None' };

test('a retired model switches to the newest mini model and is saved', async () => {
  const calls = [], saved = [];
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith('/models')) return { ok: true, json: async () => ({ data: [{ id: 'gpt-5-mini' }, { id: 'gpt-5.1-mini' }] }) };
    const body = JSON.parse(init.body); calls.push(body.model);
    if (body.model === 'gpt-5-mini') return { ok: false, status: 400, json: async () => ({ error: { message: 'The model `gpt-5-mini` has been deprecated', param: 'model' } }) };
    return { ok: true, json: async () => ({ model: body.model, output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(seo) }] }] }) };
  };
  const result = await generateEtsySeo({ image: { base64: 'AA' }, apiKey: 'k', fetchImpl, settings: { model: 'gpt-5-mini', instructions: DEFAULT_AI_SEO_INSTRUCTIONS },
    saveModel: async model => saved.push(model) });
  assert.deepEqual(calls, ['gpt-5-mini', 'gpt-5.1-mini']);
  assert.equal(result.model, 'gpt-5.1-mini');
  assert.deepEqual(saved, ['gpt-5.1-mini']);
});

test('a wrong API key does not trigger a model switch', async () => {
  let listed = false;
  const fetchImpl = async url => {
    if (url.endsWith('/models')) { listed = true; return { ok: true, json: async () => ({ data: [] }) }; }
    return { ok: false, status: 401, json: async () => ({ error: { message: 'Incorrect API key' } }) };
  };
  await assert.rejects(generateEtsySeo({ image: { base64: 'AA' }, apiKey: 'k', fetchImpl, settings: { model: 'gpt-x', instructions: 'x' } }), /API key/);
  assert.equal(listed, false);
});
