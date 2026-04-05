const express = require('express');
const path = require('path');
const fs = require('fs');
const { runCucumber, listReports, reportsDir } = require('./testRunner');

const app = express();
app.use(express.json());

// Serve HTML reports as static files under /reports/files/
app.use('/reports/files', express.static(reportsDir));

const runs = new Map(); // in-memory store for async run results

function makeRunId() {
  return `run_${Date.now()}`;
}

/**
 * POST /run
 * Runs cucumber tests synchronously and returns the result.
 *
 * Body (all optional):
 *   { feature: "features/example.feature", tags: "@smoke", scenario: "A simple passing test" }
 */
app.post('/run', async (req, res) => {
  const { feature, tags, scenario } = req.body || {};
  const runId = makeRunId();
  try {
    const result = await runCucumber(runId, { feature, tags, scenario });
    res.status(result.passed ? 200 : 500).json({
      runId,
      passed: result.passed,
      exitCode: result.exitCode,
      consoleOutput: result.consoleOutput,
      reports: {
        json: `/reports/files/${runId}.json`,
        html: `/reports/files/${runId}.html`,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /run/async
 * Starts a cucumber run in the background and returns a run ID immediately.
 */
app.post('/run/async', (req, res) => {
  const { feature, tags, scenario } = req.body || {};
  const runId = makeRunId();

  runs.set(runId, { status: 'running', startedAt: new Date().toISOString() });

  runCucumber(runId, { feature, tags, scenario }).then((result) => {
    runs.set(runId, {
      status: result.passed ? 'passed' : 'failed',
      passed: result.passed,
      exitCode: result.exitCode,
      consoleOutput: result.consoleOutput,
      completedAt: new Date().toISOString(),
      reports: {
        json: `/reports/files/${runId}.json`,
        html: `/reports/files/${runId}.html`,
      },
    });
  });

  res.status(202).json({ runId, status: 'running' });
});

/**
 * GET /run/:runId
 * Polls the status of an async run.
 */
app.get('/run/:runId', (req, res) => {
  const run = runs.get(req.params.runId);
  if (!run) return res.status(404).json({ error: 'Run not found' });
  res.json(run);
});

/**
 * GET /reports
 * Lists all past reports (newest first) with scenario pass/fail summary.
 */
app.get('/reports', (_req, res) => {
  try {
    const reports = listReports().map(r => ({
      ...r,
      links: {
        json: `/reports/files/${r.runId}.json`,
        html: r.hasHtml ? `/reports/files/${r.runId}.html` : null,
      },
    }));
    res.json({ total: reports.length, reports });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /reports/:runId
 * Returns metadata + links for a specific report.
 */
app.get('/reports/:runId', (req, res) => {
  const { runId } = req.params;
  const jsonPath = path.join(reportsDir, `${runId}.json`);
  const htmlPath = path.join(reportsDir, `${runId}.html`);

  if (!fs.existsSync(jsonPath)) {
    return res.status(404).json({ error: 'Report not found' });
  }

  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  let total = 0, passed = 0, failed = 0;
  for (const feature of data) {
    for (const scenario of (feature.elements || [])) {
      total++;
      const scenarioPassed = scenario.steps.every(
        s => s.result && s.result.status === 'passed'
      );
      scenarioPassed ? passed++ : failed++;
    }
  }

  res.json({
    runId,
    summary: { total, passed, failed },
    links: {
      json: `/reports/files/${runId}.json`,
      html: fs.existsSync(htmlPath) ? `/reports/files/${runId}.html` : null,
    },
  });
});

/**
 * GET /health
 */
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Test runner server listening on port ${PORT}`);
  console.log('Endpoints:');
  console.log('  POST /run              - Run tests synchronously');
  console.log('  POST /run/async        - Run tests asynchronously');
  console.log('  GET  /run/:runId       - Poll async run status');
  console.log('  GET  /reports          - List all reports');
  console.log('  GET  /reports/:runId   - Single report metadata');
  console.log('  GET  /reports/files/*  - Serve raw JSON / HTML report');
  console.log('  GET  /health           - Health check');
});

module.exports = app;
