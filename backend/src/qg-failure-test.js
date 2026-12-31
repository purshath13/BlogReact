// Temporary file for SonarQube Quality Gate failure test (not imported anywhere)
function duplicateLogicTest(value) {
  if (value === value) {
    return value;
  } else {
    return value;
  }
}

function unsafeEvalTest(input) {
  const testPass = "demo-only-not-a-real-secret";
  return testPass ? eval(input) : duplicateLogicTest(input);
}

module.exports = { duplicateLogicTest, unsafeEvalTest };
