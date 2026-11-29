import { useState } from "react";
import { validateTestCase } from "../services/compilerValidationService";
import type { CodingBuilderQuestion } from "../screens/examBuilder/examBuilderScreen.types";
import { DEFAULT_TEST_TIME_LIMIT_MS, validateQuestionForSave } from "../lib/questionValidation";

// One test case's validation status, keyed by the test case's id.
export interface TestCaseValidationResult {
  status: "running" | "passed" | "failed" | "error"; // where this test case is right now
  actualOutput?: string; // what the program printed, shown on failure
  message?: string; // compile error, runtime error, or a generic failure reason
}

// Tracks each test case independently while the compiler validates the question.
export function useValidateTestCases() {
  const [results, setResults] = useState<Record<string, TestCaseValidationResult>>({});
  const [isValidating, setIsValidating] = useState(false);

  // Updates just one test case's result, keeping the others untouched.
  const setOneResult = (testCaseId: string, result: TestCaseValidationResult) => {
    setResults((prev) => ({ ...prev, [testCaseId]: result }));
  };

  // Validate two hosted cases at a time. Local development uses one GCC process at a time.
  async function validateAll(question: CodingBuilderQuestion): Promise<void> {
    try {
      validateQuestionForSave(question);
    } catch (error) {
      setResults(Object.fromEntries(question.testCases.map((test) => [test.id, {
        status: "error", message: error instanceof Error ? error.message : "Invalid time limit.",
      }])));
      return;
    }
    setIsValidating(true);

    async function validateOne(testCase: CodingBuilderQuestion["testCases"][number]) {
      setOneResult(testCase.id, { status: "running" });

      try {
        const response = await validateTestCase({
          programType: question.programType,
          referenceSolution: question.referenceSolution,
          mainCode: question.programType === "cFunction" ? question.mainCode : undefined,
          input: testCase.input,
          expectedOutput: testCase.expectedOutput,
          timeLimitMs: testCase.timeLimitMs ?? DEFAULT_TEST_TIME_LIMIT_MS,
        });

        if (response.compileError !== null) {
          setOneResult(testCase.id, {
            status: "error",
            message: response.compileError || "Compilation failed. Check the reference solution.",
          });
        } else if (response.timedOut) {
          setOneResult(testCase.id, { status: "error", message: "Timed out — check for an infinite loop." });
        } else if (response.passed) {
          setOneResult(testCase.id, { status: "passed", actualOutput: response.actualOutput });
        } else {
          setOneResult(testCase.id, {
            status: "failed",
            actualOutput: response.actualOutput,
            message: response.runtimeError ?? undefined,
          });
        }
      } catch (err) {
        // Server unreachable, or some other network-level failure.
        setOneResult(testCase.id, {
          status: "error",
          message: err instanceof Error ? err.message : "Validation failed unexpectedly.",
        });
      }
    }

    const batchSize = import.meta.env.DEV ? 1 : 2;
    try {
      for (let index = 0; index < question.testCases.length; index += batchSize) {
        await Promise.all(question.testCases.slice(index, index + batchSize).map(validateOne));
      }
    } finally {
      setIsValidating(false);
    }
  }

  // Clears every result, e.g. after the teacher edits the reference solution.
  const clearResults = () => setResults({});

  return { results, isValidating, validateAll, clearResults };
}
