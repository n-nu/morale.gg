const ref = process.env.VERCEL_GIT_COMMIT_REF?.trim();

if (ref === "staging" || ref === "main" || ref === "morale-candidate") {
  console.log(`Ignoring independent Vercel Git build for protected ref: ${ref}`);
  process.exit(0);
}

console.log("Allowing feature-branch Preview build.");
process.exit(1);
