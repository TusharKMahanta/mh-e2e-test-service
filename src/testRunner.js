const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const reporter = require('cucumber-html-reporter');

const cucumberBin = path.resolve(__dirname, '../node_modules/.bin/cucumber-js');
const rootDir = path.resolve(__dirname, '..');
const reportsDir = path.resolve(rootDir, 'reports');

fs.mkdirSync(reportsDir, { recursive: true });

/**
 * Runs cucumber tests, saves JSON + HTML reports per run.
 * @param {string} runId
 * @param {Object} options
 * @param {string} [options.feature]   - Path or glob for a specific feature file
 * @param {string} [options.tags]      - Tag expression e.g. "@smoke"
 * @param {string} [options.scenario]  - Scenario name filter
 * @returns {Promise<{ exitCode: number, passed: boolean, jsonReport: string, htmlReport: string }>}
 */
function runCucumber(runId, options = {}) {
  return new Promise((resolve, reject) => {
    const jsonReport = path.join(reportsDir, `${runId}.json`);
    const htmlReport = path.join(reportsDir, `${runId}.html`);

    const args = [
      '--format', `json:${jsonReport}`,
      '--format', 'progress',
    ];

    if (options.feature) args.push(options.feature);
    if (options.tags)    args.push('--tags', options.tags);
    if (options.scenario) args.push('--name', options.scenario);

    const proc = spawn(cucumberBin, args, {
      cwd: rootDir,
      env: { ...process.env },
    });

    let consoleOutput = '';
    proc.stdout.on('data', (data) => { consoleOutput += data.toString(); });
    proc.stderr.on('data', (data) => { consoleOutput += data.toString(); });

    proc.on('close', (exitCode) => {
      try {
        reporter.generate({
          theme: 'bootstrap',
          jsonFile: jsonReport,
          output: htmlReport,
          reportSuiteAsScenarios: true,
          scenarioTimestamp: true,
          launchReport: false,
          metadata: {
            'Run ID': runId,
            'Tags': options.tags || 'all',
            'Feature': options.feature || 'all',
          },
        });
      } catch (err) {
        // HTML generation failure should not block the result
        console.error('HTML report generation failed:', err.message);
      }

      resolve({
        exitCode,
        passed: exitCode === 0,
        consoleOutput,
        jsonReport,
        htmlReport,
      });
    });

    proc.on('error', reject);
  });
}

/**
 * Returns metadata for all existing reports, newest first.
 */
function listReports() {
  const files = fs.readdirSync(reportsDir).filter(f => f.endsWith('.json'));
  return files
    .map((f) => {
      const runId = f.replace('.json', '');
      const jsonPath = path.join(reportsDir, f);
      const htmlPath = path.join(reportsDir, `${runId}.html`);
      const stat = fs.statSync(jsonPath);

      let summary = null;
      try {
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
        summary = { total, passed, failed };
      } catch (_) {}

      return {
        runId,
        createdAt: stat.mtime.toISOString(),
        hasHtml: fs.existsSync(htmlPath),
        summary,
      };
    })
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

module.exports = { runCucumber, listReports, reportsDir };
