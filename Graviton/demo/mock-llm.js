#!/usr/bin/env node

const http = require('http');

const sectionGrades = {
  'Theory and Concepts': {
    score: 2,
    comment: '',
  },
  'Wooden Stick Measurements': {
    score: 3,
    comment: '',
  },
  'Uncertainty Calculation (Wooden Stick)': {
    score: 2,
    comment: '',
  },
  'Standard Deviation & Normal Distribution': {
    score: 3,
    comment: 'Mostly correct percentages, but the explanation of the 1-sigma versus 2-sigma interpretation is a bit thin.',
  },
  'Area Estimation (Wooden Stick)': {
    score: 1,
    comment: '',
  },
  'Meter Stick Measurements': {
    score: 2,
    comment: '',
  },
  'Area Calculation (Meter Stick)': {
    score: 1,
    comment: '',
  },
  'Error Propagation': {
    score: 2.5,
    comment: 'The propagation formula and substitution are correct; only a minor rounding/detail issue remains in the final presentation.',
  },
  'Discrepancy & Relative Uncertainty': {
    score: 2,
    comment: '',
  },
  'Conclusion': {
    score: 3,
    comment: 'Good comparison of the two methods, but the discussion does not clearly address uncertainty overlap and what that implies for agreement confidence.',
  },
};

function extractSection(prompt = '') {
  const match = prompt.match(/Section:\s*(.+)/);
  return match ? match[1].trim() : null;
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }

  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
  });

  req.on('end', () => {
    try {
      const parsed = JSON.parse(body || '{}');
      const prompt = parsed?.messages?.[0]?.content || '';
      const section = extractSection(prompt);
      const grade = sectionGrades[section] || {
        score: 0,
        comment: `No mock grade configured for section: ${section || 'unknown'}`,
      };

      const response = {
        id: 'chatcmpl-demo',
        object: 'chat.completion',
        created: Math.floor(Date.now() / 1000),
        model: parsed?.model || 'mock-grader',
        choices: [
          {
            index: 0,
            message: {
              role: 'assistant',
              content: JSON.stringify(grade),
            },
            finish_reason: 'stop',
          },
        ],
      };

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(response));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message || String(err) }));
    }
  });
});

const port = Number(process.env.MOCK_LLM_PORT || 4141);
server.listen(port, '127.0.0.1', () => {
  console.log(`Mock LLM listening on http://127.0.0.1:${port}/v1/chat/completions`);
});
