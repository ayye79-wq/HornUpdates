// Shared Claude call with structured JSON output, used by the drafter and the
// Monday suggestion step. Needs ANTHROPIC_API_KEY.
import Anthropic from '@anthropic-ai/sdk';

export const MODEL = 'claude-opus-5-5';

let client;

export async function callClaude(system, content, schema, { effort = 'high' } = {}) {
  client ??= new Anthropic();
  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort, format: { type: 'json_schema', schema } },
    system,
    messages: [{ role: 'user', content }]
  });
  if (response.stop_reason === 'refusal') throw new Error(`model declined (${response.stop_details?.category ?? 'no category'})`);
  if (response.stop_reason === 'max_tokens') throw new Error('response hit max_tokens before finishing');
  const text = response.content.filter(block => block.type === 'text').map(block => block.text).join('');
  return { result: JSON.parse(text), usage: response.usage, model: response.model };
}
