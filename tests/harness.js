'use strict';

var pass = 0;
var fail = 0;

function test(name, fn) {
  try {
    fn();
    pass++;
  } catch (e) {
    fail++;
    console.log('  ✗ ' + name + ' — ' + e.message);
  }
}

function done(label) {
  console.log(label + ': ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail > 0 ? 1 : 0);
}

module.exports = { test: test, done: done, assert: require('assert') };
