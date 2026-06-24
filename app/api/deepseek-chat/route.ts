import { NextRequest } from 'next/server';

/**
 * DeepSeek Chat API Route
 *
 * Proxies requests to DeepSeek's OpenAI-compatible API.
 * The API key is received per-request and never stored.
 * Supports streaming responses via Server-Sent Events.
 */

const DEEPSEEK_BASE_URL = 'https://api.deepseek.com';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { messages, apiKey, model } = body;

    // Validate required fields
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: 'API Key 缺失，请在设置中填写你的 DeepSeek API Key。' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return new Response(
        JSON.stringify({ error: '消息列表不能为空。' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const selectedModel = model || 'deepseek-chat';

    // Call DeepSeek API with streaming
    const response = await fetch(`${DEEPSEEK_BASE_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: selectedModel,
        messages: messages,
        stream: true,
      }),
    });

    // If DeepSeek returned an error status
    if (!response.ok) {
      let errorBody: string;
      try {
        const errorJson = await response.json();
        errorBody = errorJson.error?.message || JSON.stringify(errorJson);
      } catch {
        errorBody = await response.text();
      }

      let userMessage: string;
      if (response.status === 401) {
        userMessage = 'API Key 无效或未授权，请检查你的 DeepSeek API Key。';
      } else if (response.status === 429) {
        userMessage = '请求过于频繁，请稍后再试。';
      } else if (response.status === 402 || response.status === 403) {
        userMessage = '账户余额不足或无权访问该模型。';
      } else {
        userMessage = `请求失败 (${response.status})：${errorBody}`;
      }

      return new Response(
        JSON.stringify({ error: userMessage }),
        { status: response.status, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Stream the response back to the client
    const encoder = new TextEncoder();

    const readableStream = new ReadableStream({
      async start(controller) {
        const reader = response.body?.getReader();
        if (!reader) {
          controller.close();
          return;
        }

        const decoder = new TextDecoder();
        let buffer = '';

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });

            // Process complete SSE events from buffer
            const lines = buffer.split('\n');
            // Keep the last incomplete line in buffer
            buffer = lines.pop() || '';

            for (const line of lines) {
              const trimmedLine = line.trim();
              if (!trimmedLine || trimmedLine === 'data: [DONE]') continue;

              if (trimmedLine.startsWith('data: ')) {
                try {
                  const jsonData = JSON.parse(trimmedLine.slice(6));
                  const content = jsonData.choices?.[0]?.delta?.content || '';
                  if (content) {
                    controller.enqueue(encoder.encode(content));
                  }
                } catch {
                  // Skip malformed JSON chunks
                }
              }
            }
          }

          // Process remaining buffer
          if (buffer.trim()) {
            const trimmedLine = buffer.trim();
            if (trimmedLine.startsWith('data: ') && trimmedLine !== 'data: [DONE]') {
              try {
                const jsonData = JSON.parse(trimmedLine.slice(6));
                const content = jsonData.choices?.[0]?.delta?.content || '';
                if (content) {
                  controller.enqueue(encoder.encode(content));
                }
              } catch {
                // Skip malformed JSON
              }
            }
          }
        } catch (err) {
          // If the client disconnects (Abort), this is expected
        } finally {
          reader.releaseLock();
          controller.close();
        }
      },
    });

    return new Response(readableStream, {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : '服务器内部错误，请稍后重试。';

    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
