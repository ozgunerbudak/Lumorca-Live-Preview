# Security policy

For a suspected vulnerability, use GitHub's **Report a vulnerability** option if available, or contact the repository owner privately. Include the version, prerequisites, and a short reproduction. Remove credentials and private source from any report.

Lumorca requires a trusted local workspace. Managed Vite runs a workspace npm script only after explicit approval. The built-in server listens on loopback and serves a limited set of file types from the chosen root. Only preview projects you trust, and keep private content outside the served root. Local processes can reach the listening port, and trusted project JavaScript can perform its own network requests.
