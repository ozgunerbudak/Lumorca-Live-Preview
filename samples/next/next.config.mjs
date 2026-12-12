export default {
  agentRules: false,
  async redirects() {
    return [{ source: "/", destination: "/tr", permanent: false }];
  },
};
