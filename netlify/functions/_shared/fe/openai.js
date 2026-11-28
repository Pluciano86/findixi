// Minimal streaming client for the OpenAI Responses API with function tools.
// No SDK: one fetch, server-sent events parsed by hand. Nothing is stored
// on the provider side (store:false).

export function createOpenAIProvider({ apiKey, model, fetchImpl = fetch, reasoningEffort = null }) {
  return {
    name: 'openai',
    model,
    // Runs one model step. Streams text through onText and resolves with the
    // output items (text and/or function calls) needed for the next step.
    async step({ instructions, input, tools, onText, signal }) {
      const body = {
        model, instructions, input, tools, stream: true, store: false,
        parallel_tool_calls: true,
        // Reasoning models need their encrypted reasoning passed back between tool steps.
        ...(isReasoningModel(model) ? { include: ['reasoning.encrypted_content'] } : {}),
        ...(reasoningEffort && isReasoningModel(model) ? { reasoning: { effort: reasoningEffort } } : {}),
      };
      const response = await fetchImpl('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
      if (!response.ok || !response.body) {
        const detail = await response.text().catch(() => '');
        const error = new Error(`provider_${response.status}`);
        error.detail = detail.slice(0, 500);
        throw error;
      }
      let finalResponse = null;
      const items = [];
      for await (const event of parseSSE(response.body)) {
        if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') onText?.(event.delta);
        else if (event.type === 'response.output_item.done' && event.item) items.push(event.item);
        else if (event.type === 'response.completed') finalResponse = event.response;
        else if (event.type === 'response.failed' || event.type === 'error') {
          const error = new Error('provider_failed');
          error.detail = JSON.stringify(event).slice(0, 500);
          throw error;
        }
      }
      const output = finalResponse?.output?.length ? finalResponse.output : items;
      return {
        output,
        calls: output.filter((o) => o.type === 'function_call'),
        text: output.filter((o) => o.type === 'message').flatMap((m) => m.content || []).filter((c) => c.type === 'output_text').map((c) => c.text).join(''),
        usage: finalResponse?.usage || null,
      };
    },
  };
}

export async function* parseSSE(stream) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of stream) {
    buffer += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
    let index;
    while ((index = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const raw = buffer.slice(0, index);
      buffer = buffer.slice(index).replace(/^\r?\n\r?\n/, '');
      const data = raw.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trimStart()).join('\n');
      if (!data || data === '[DONE]') continue;
      try { yield JSON.parse(data); } catch { /* ignore malformed keep-alive */ }
    }
  }
}

export const isReasoningModel = (model) => /^(gpt-5|gpt-6|o\d)/.test(String(model || ''));
