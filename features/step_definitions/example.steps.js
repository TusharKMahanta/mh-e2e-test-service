const { Given, When, Then } = require('@cucumber/cucumber');
const assert = require('assert');

let context = {};

Given('I have a working setup', function () {
  context.setup = true;
});

When('I run the test', function () {
  context.action = 'run';
});

When('I perform an action', function () {
  context.action = 'action';
});

Then('it should pass', function () {
  assert.strictEqual(context.setup, true);
});

Then('the result should be successful', function () {
  assert.ok(context.action);
});
