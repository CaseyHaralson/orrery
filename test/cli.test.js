const assert = require("node:assert/strict");
const { execFile, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const repoRoot = path.resolve(__dirname, "..");
const binPath = path.join(repoRoot, "bin", "orrery.js");
const pkg = require(path.join(repoRoot, "package.json"));

function runCli(args, options = {}) {
  return new Promise((resolve) => {
    const execOptions = {
      encoding: "utf8",
      timeout: 30000, // 30 second timeout to prevent tests from hanging
      ...options
    };
    execFile(
      process.execPath,
      [binPath, ...args],
      execOptions,
      (error, stdout, stderr) => {
        const code =
          error && typeof error.code === "number" ? error.code : error ? 1 : 0;
        resolve({ code, stdout: stdout || "", stderr: stderr || "" });
      }
    );
  });
}

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// Clean env without ORRERY_WORK_DIR so CLI uses <cwd>/.agent-work
function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  delete env.ORRERY_WORK_DIR;
  return env;
}

function cleanupDir(dirPath) {
  fs.rmSync(dirPath, { recursive: true, force: true });
}

function initTempGitRepo() {
  const gitDir = createTempDir("orrery-git-");
  execFileSync("git", ["init"], { cwd: gitDir, stdio: "ignore" });
  fs.writeFileSync(path.join(gitDir, "README.md"), "test\n");
  execFileSync("git", ["add", "."], { cwd: gitDir, stdio: "ignore" });
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Orrery Test",
      "-c",
      "user.email=orrery@example.com",
      "commit",
      "-m",
      "init"
    ],
    { cwd: gitDir, stdio: "ignore" }
  );
  return gitDir;
}

test("orrery --help shows usage", async () => {
  const result = await runCli(["--help"]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Usage: orrery/);
});

test("orrery --version shows package version", async () => {
  const result = await runCli(["--version"]);
  assert.equal(result.code, 0);
  assert.equal(result.stdout.trim(), pkg.version);
});

test("orrery manual outputs HELP.md content", async () => {
  const result = await runCli(["manual"]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Orrery CLI Reference/);
});

test("orrery install-skills --dry-run lists files", async (t) => {
  const homeDir = createTempDir("orrery-home-");
  fs.mkdirSync(path.join(homeDir, ".codex"), { recursive: true });
  t.after(() => cleanupDir(homeDir));

  const env = { ...process.env, HOME: homeDir, USERPROFILE: homeDir };
  const result = await runCli(
    ["install-skills", "--dry-run", "--agent", "codex"],
    {
      env
    }
  );

  assert.equal(result.code, 0);
  assert.match(result.stdout, /Dry run enabled/);
  assert.match(result.stdout, /\[dry-run\] copy/);
});

test("orrery status shows no plans for empty project", async (t) => {
  const projectDir = createTempDir("orrery-project-");
  t.after(() => cleanupDir(projectDir));

  const result = await runCli(["status"], { cwd: projectDir });
  assert.equal(result.code, 0);
  assert.match(result.stdout, /No plans found/);
});

test("orrery orchestrate exits cleanly with no plans", async (t) => {
  const projectDir = createTempDir("orrery-project-");
  const gitRepo = initTempGitRepo();
  t.after(() => {
    cleanupDir(projectDir);
    cleanupDir(gitRepo);
  });

  const env = {
    ...process.env,
    GIT_DIR: path.join(gitRepo, ".git"),
    GIT_WORK_TREE: gitRepo
  };
  const result = await runCli(["orchestrate"], { cwd: projectDir, env });

  assert.equal(result.code, 0);
  assert.match(result.stdout, /No new plans to process/);
});

test("orrery exec alias works", async (t) => {
  const projectDir = createTempDir("orrery-project-");
  const gitRepo = initTempGitRepo();
  t.after(() => {
    cleanupDir(projectDir);
    cleanupDir(gitRepo);
  });

  const env = {
    ...process.env,
    GIT_DIR: path.join(gitRepo, ".git"),
    GIT_WORK_TREE: gitRepo
  };
  const result = await runCli(["exec"], { cwd: projectDir, env });

  assert.equal(result.code, 0);
  assert.match(result.stdout, /No new plans to process/);
});

test("orrery resume --help shows usage", async () => {
  const result = await runCli(["resume", "--help"]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Unblock steps and resume orchestration/);
  assert.match(result.stdout, /--step/);
  assert.match(result.stdout, /--dry-run/);
});

test("orrery resume shows error when not on work branch", async (t) => {
  const gitRepo = initTempGitRepo();
  t.after(() => {
    cleanupDir(gitRepo);
  });

  const result = await runCli(["resume"], { cwd: gitRepo });
  assert.equal(result.code, 1);
  // Error goes to stderr
  assert.match(result.stderr, /Not on a work branch/);
});

test("orrery status shows blocked reason for blocked steps", async (t) => {
  const projectDir = createTempDir("orrery-project-");
  const plansDir = path.join(projectDir, ".agent-work", "plans");
  fs.mkdirSync(plansDir, { recursive: true });

  // Create a plan with a blocked step
  const planContent = `metadata:
  name: test-plan
steps:
  - id: step-1
    description: First step
    status: complete
  - id: step-2
    description: Second step
    status: blocked
    blocked_reason: Could not connect to database
  - id: step-3
    description: Third step
    status: pending
`;
  fs.writeFileSync(path.join(plansDir, "test-plan.yaml"), planContent);
  t.after(() => cleanupDir(projectDir));

  const result = await runCli(["status", "--plan", "test-plan.yaml"], {
    cwd: projectDir,
    env: cleanEnv()
  });
  assert.equal(result.code, 0);
  assert.match(result.stdout, /blocked step-2/);
  assert.match(result.stdout, /Reason: Could not connect to database/);
});

// Helper to create a git repo on a specific branch with a plan
function initGitRepoWithPlan(branchName, planContent) {
  const gitDir = createTempDir("orrery-git-");
  execFileSync("git", ["init"], { cwd: gitDir, stdio: "ignore" });
  fs.writeFileSync(path.join(gitDir, "README.md"), "test\n");
  execFileSync("git", ["add", "."], { cwd: gitDir, stdio: "ignore" });
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Orrery Test",
      "-c",
      "user.email=orrery@example.com",
      "commit",
      "-m",
      "init"
    ],
    { cwd: gitDir, stdio: "ignore" }
  );

  // Create and checkout the work branch
  execFileSync("git", ["checkout", "-b", branchName], {
    cwd: gitDir,
    stdio: "ignore"
  });

  // Create the plan directory and file
  const plansDir = path.join(gitDir, ".agent-work", "plans");
  fs.mkdirSync(plansDir, { recursive: true });
  const planPath = path.join(plansDir, "test-plan.yaml");
  fs.writeFileSync(planPath, planContent);

  // Stage and commit the plan
  execFileSync("git", ["add", "."], { cwd: gitDir, stdio: "ignore" });
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Orrery Test",
      "-c",
      "user.email=orrery@example.com",
      "commit",
      "-m",
      "add plan"
    ],
    { cwd: gitDir, stdio: "ignore" }
  );

  return { gitDir, planPath, plansDir };
}

test("orrery resume --dry-run shows blocked steps preview", async (t) => {
  const planContent = `metadata:
  name: test-plan
  work_branch: plan/test-feature
steps:
  - id: step-1
    description: First step
    status: complete
  - id: step-2
    description: Second step
    status: blocked
    blocked_reason: API unavailable
`;
  const { gitDir, planPath } = initGitRepoWithPlan(
    "plan/test-feature",
    planContent
  );
  t.after(() => cleanupDir(gitDir));

  const result = await runCli(["resume", "--dry-run"], {
    cwd: gitDir,
    env: cleanEnv()
  });
  assert.equal(result.code, 0);
  assert.match(result.stdout, /detected plan: test-plan.yaml/);
  assert.match(result.stdout, /Dry run/);
  assert.match(result.stdout, /step-2/);
  assert.match(result.stdout, /was blocked: API unavailable/);

  // Verify the plan file was NOT changed
  const unchangedContent = fs.readFileSync(planPath, "utf8");
  assert.match(unchangedContent, /status: blocked/);
});

test("orrery resume --step unblocks specific step in dry-run", async (t) => {
  const planContent = `metadata:
  name: test-plan
  work_branch: plan/test-feature
steps:
  - id: step-1
    description: First step
    status: blocked
    blocked_reason: Error 1
  - id: step-2
    description: Second step
    status: blocked
    blocked_reason: Error 2
`;
  const { gitDir, planPath } = initGitRepoWithPlan(
    "plan/test-feature",
    planContent
  );
  t.after(() => cleanupDir(gitDir));

  const result = await runCli(["resume", "--step", "step-1", "--dry-run"], {
    cwd: gitDir,
    env: cleanEnv()
  });
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Dry run/);
  assert.match(result.stdout, /step-1/);
  // Should not mention step-2
  assert.ok(!result.stdout.includes("step-2"));

  // Verify the plan file was NOT changed
  const unchangedContent = fs.readFileSync(planPath, "utf8");
  assert.match(unchangedContent, /status: blocked/);
});

test("orrery resume with invalid --step shows error", async (t) => {
  const planContent = `metadata:
  name: test-plan
  work_branch: plan/test-feature
steps:
  - id: step-1
    description: First step
    status: blocked
    blocked_reason: Error 1
`;
  const { gitDir } = initGitRepoWithPlan("plan/test-feature", planContent);
  t.after(() => cleanupDir(gitDir));

  const result = await runCli(["resume", "--step", "non-existent"], {
    cwd: gitDir,
    env: cleanEnv()
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Step "non-existent" is not blocked/);
});

test("orrery resume with no blocked steps shows message and would resume", async (t) => {
  const planContent = `metadata:
  name: test-plan
  work_branch: plan/test-feature
steps:
  - id: step-1
    description: First step
    status: complete
`;
  const { gitDir } = initGitRepoWithPlan("plan/test-feature", planContent);
  t.after(() => cleanupDir(gitDir));

  const result = await runCli(["resume", "--dry-run"], {
    cwd: gitDir,
    env: cleanEnv()
  });
  assert.equal(result.code, 0);
  assert.match(result.stdout, /No blocked steps to unblock/);
  assert.match(result.stdout, /Dry run: would resume orchestration/);
});

// ============================================================================
// Background execution tests
// ============================================================================

test("orrery exec --background --dry-run runs in foreground with note", async (t) => {
  const projectDir = createTempDir("orrery-project-");
  const gitRepo = initTempGitRepo();
  t.after(() => {
    cleanupDir(projectDir);
    cleanupDir(gitRepo);
  });

  const env = {
    ...process.env,
    GIT_DIR: path.join(gitRepo, ".git"),
    GIT_WORK_TREE: gitRepo
  };
  const result = await runCli(["exec", "--background", "--dry-run"], {
    cwd: projectDir,
    env
  });

  assert.equal(result.code, 0);
  assert.match(result.stdout, /--background with --dry-run runs in foreground/);
});

// Wait for a process to exit, up to timeoutMs. Returns true if it exited.
async function waitForExit(pid, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

test("orrery exec --background spawns and exits", async (t) => {
  const gitRepo = initTempGitRepo();
  let backgroundPid;
  t.after(async () => {
    // On Windows a directory can't be removed while a process is using it
    // as its cwd, so let the background orchestrator finish first.
    if (backgroundPid) await waitForExit(backgroundPid);
    cleanupDir(gitRepo);
  });

  const result = await runCli(["exec", "--background"], { cwd: gitRepo });

  assert.equal(result.code, 0);
  assert.match(result.stdout, /Background execution started/);
  assert.match(result.stdout, /orrery status/);
  const pidMatch = result.stdout.match(/PID (\d+)/);
  backgroundPid = pidMatch && Number(pidMatch[1]);
});

// ============================================================================
// Lock prevents double execution tests
// ============================================================================

// ============================================================================
// resume --plan tests
// ============================================================================

test("orrery resume --plan finds correct plan in dry-run", async (t) => {
  const planContent = `metadata:
  name: test-plan
  work_branch: plan/test-feature
steps:
  - id: step-1
    description: First step
    status: blocked
    blocked_reason: Test failure
`;
  const { gitDir } = initGitRepoWithPlan("plan/test-feature", planContent);
  t.after(() => cleanupDir(gitDir));

  const result = await runCli(
    ["resume", "--plan", "test-plan.yaml", "--dry-run"],
    { cwd: gitDir, env: cleanEnv() }
  );
  assert.equal(result.code, 0);
  assert.match(result.stdout, /step-1/);
  assert.match(result.stdout, /Dry run/);
});

test("orrery resume --plan errors for nonexistent file", async (t) => {
  const gitRepo = initTempGitRepo();
  t.after(() => cleanupDir(gitRepo));

  const result = await runCli(
    ["resume", "--plan", "nonexistent.yaml", "--dry-run"],
    { cwd: gitRepo, env: cleanEnv() }
  );
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Plan not found/);
});

test("orrery resume --plan errors when on wrong branch", async (t) => {
  const planContent = `metadata:
  name: test-plan
  work_branch: plan/other-branch
steps:
  - id: step-1
    description: First step
    status: blocked
    blocked_reason: Error
`;
  // Create repo on master/main, not on plan/other-branch
  const gitDir = createTempDir("orrery-git-");
  execFileSync("git", ["init"], { cwd: gitDir, stdio: "ignore" });
  fs.writeFileSync(path.join(gitDir, "README.md"), "test\n");
  execFileSync("git", ["add", "."], { cwd: gitDir, stdio: "ignore" });
  execFileSync(
    "git",
    [
      "-c",
      "user.name=Orrery Test",
      "-c",
      "user.email=orrery@example.com",
      "commit",
      "-m",
      "init"
    ],
    { cwd: gitDir, stdio: "ignore" }
  );

  const plansDir = path.join(gitDir, ".agent-work", "plans");
  fs.mkdirSync(plansDir, { recursive: true });
  fs.writeFileSync(path.join(plansDir, "test-plan.yaml"), planContent);
  t.after(() => cleanupDir(gitDir));

  const result = await runCli(
    ["resume", "--plan", "test-plan.yaml", "--dry-run"],
    { cwd: gitDir, env: cleanEnv() }
  );
  assert.equal(result.code, 1);
  assert.match(result.stderr, /Plan expects branch/);
});

test("orrery resume --plan errors when plan has no work_branch", async (t) => {
  const planContent = `metadata:
  name: test-plan
steps:
  - id: step-1
    description: First step
    status: pending
`;
  const gitRepo = initTempGitRepo();
  const plansDir = path.join(gitRepo, ".agent-work", "plans");
  fs.mkdirSync(plansDir, { recursive: true });
  fs.writeFileSync(path.join(plansDir, "test-plan.yaml"), planContent);
  t.after(() => cleanupDir(gitRepo));

  const result = await runCli(
    ["resume", "--plan", "test-plan.yaml", "--dry-run"],
    { cwd: gitRepo, env: cleanEnv() }
  );
  assert.equal(result.code, 1);
  assert.match(result.stderr, /hasn't been dispatched/);
});

test("orrery resume --plan combined with --step works", async (t) => {
  const planContent = `metadata:
  name: test-plan
  work_branch: plan/test-feature
steps:
  - id: step-1
    description: First step
    status: blocked
    blocked_reason: Error 1
  - id: step-2
    description: Second step
    status: blocked
    blocked_reason: Error 2
`;
  const { gitDir } = initGitRepoWithPlan("plan/test-feature", planContent);
  t.after(() => cleanupDir(gitDir));

  const result = await runCli(
    ["resume", "--plan", "test-plan.yaml", "--step", "step-1", "--dry-run"],
    { cwd: gitDir, env: cleanEnv() }
  );
  assert.equal(result.code, 0);
  assert.match(result.stdout, /step-1/);
  assert.ok(!result.stdout.includes("step-2"));
});

test("orrery resume not on work branch suggests --plan", async (t) => {
  const gitRepo = initTempGitRepo();
  t.after(() => cleanupDir(gitRepo));

  const result = await runCli(["resume"], { cwd: gitRepo, env: cleanEnv() });
  assert.equal(result.code, 1);
  assert.match(result.stdout, /--plan/);
});

// ============================================================================
// Lock and status tests
// ============================================================================

// ============================================================================
// plans-dir tests
// ============================================================================

test("orrery plans-dir prints default plans directory", async (t) => {
  const projectDir = createTempDir("orrery-project-");
  t.after(() => cleanupDir(projectDir));

  // Unset ORRERY_WORK_DIR to test default behavior
  const result = await runCli(["plans-dir"], {
    cwd: projectDir,
    env: cleanEnv()
  });
  assert.equal(result.code, 0);
  const output = result.stdout.trim();
  assert.ok(
    output.endsWith(path.join(".agent-work", "plans")),
    `Expected path ending with .agent-work/plans, got: ${output}`
  );
  assert.ok(
    output.startsWith(projectDir),
    `Expected path starting with ${projectDir}, got: ${output}`
  );
});

test("orrery plans-dir respects ORRERY_WORK_DIR", async (t) => {
  const projectDir = createTempDir("orrery-project-");
  const workDir = createTempDir("orrery-workdir-");
  t.after(() => {
    cleanupDir(projectDir);
    cleanupDir(workDir);
  });

  const env = { ...process.env, ORRERY_WORK_DIR: workDir };
  const result = await runCli(["plans-dir"], { cwd: projectDir, env });
  assert.equal(result.code, 0);
  const output = result.stdout.trim();
  assert.ok(
    output.startsWith(workDir),
    `Expected path starting with ${workDir}, got: ${output}`
  );
  assert.ok(
    output.endsWith("plans"),
    `Expected path ending with plans, got: ${output}`
  );
});

test("orrery status shows stale lock note", async (t) => {
  const projectDir = createTempDir("orrery-project-");
  const plansDir = path.join(projectDir, ".agent-work", "plans");
  fs.mkdirSync(plansDir, { recursive: true });

  // Create a stale lock file
  const lockData = {
    pid: 99999999,
    startedAt: "2024-01-01T00:00:00Z",
    command: "exec"
  };
  fs.writeFileSync(
    path.join(projectDir, ".agent-work", "exec.lock"),
    JSON.stringify(lockData)
  );

  t.after(() => cleanupDir(projectDir));

  const result = await runCli(["status"], { cwd: projectDir, env: cleanEnv() });
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Stale lock detected/);
});
