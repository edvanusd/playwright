const secrets = [process.env.CRM_TEST_PASSWORD, process.env.CRM_TEST_USERNAME].filter(Boolean);
function clean(value) {
  let text = String(value || '').replace(/\x1b\[[0-9;]*m/g, '');
  for (const secret of secrets) text = text.split(secret).join('[disamarkan]');
  return text.slice(0, 2500);
}
function emit(event) { process.stdout.write(`DASH_EVENT ${JSON.stringify(event)}\n`); }
function info(test) { return { id: test.id, title: test.title, project: test.parent.project()?.name || '' }; }
module.exports = class {
  onBegin(config, suite) { emit({ type: 'begin', tests: suite.allTests().map(info) }); }
  onTestBegin(test) { emit({ type: 'test-begin', id: test.id }); }
  onStepBegin(test, result, step) {
    if (step.category === 'test.step') emit({ type: 'step-begin', id: test.id, title: step.title });
  }
  onStepEnd(test, result, step) {
    if (step.category === 'test.step') emit({ type: 'step-end', id: test.id, title: step.title,
      duration: step.duration, status: step.error ? 'failed' : 'passed', error: clean(step.error?.message) });
  }
  onTestEnd(test, result) {
    emit({ type: 'test-end', ...info(test), status: result.status, duration: result.duration,
      error: result.errors.map(e => clean(e.message)).join('\n').slice(0, 5000) });
  }
  onError(error) { emit({ type: 'error', message: clean(error.message) }); }
  onEnd(result) { emit({ type: 'end', status: result.status }); }
};
