export const CHAT_TOOL_LABELS: Record<
  string,
  { running: string; done: string }
> = {
  getUserProfile: {
    running: "Checking financial profile…",
    done: "Checked financial profile",
  },
  getDataAvailability: {
    running: "Checking available financial data…",
    done: "Checked available financial data",
  },
  getNetWorthOverview: {
    running: "Reviewing net worth & accounts…",
    done: "Reviewed net worth & accounts",
  },
  getAccountHistory: {
    running: "Checking account balance history…",
    done: "Checked account balance history",
  },
  getSpendingSummary: {
    running: "Summarizing monthly spending…",
    done: "Summarized monthly spending",
  },
  getMerchantBreakdown: {
    running: "Analyzing merchants & recurring bills…",
    done: "Analyzed merchants & recurring bills",
  },
  searchTransactions: {
    running: "Searching transactions…",
    done: "Searched transactions",
  },
  calculateFinancialProjection: {
    running: "Calculating financial projections…",
    done: "Calculated financial projections",
  },
  researchPublicFinance: {
    running: "Researching public benchmarks & rates…",
    done: "Researched public benchmarks & rates",
  },
  google_search: {
    running: "Searching the web…",
    done: "Searched the web",
  },
  "server:GOOGLE_SEARCH_WEB": {
    running: "Searching the web…",
    done: "Searched the web",
  },
  "server:GOOGLE_SEARCH": {
    running: "Searching the web…",
    done: "Searched the web",
  },
  url_context: {
    running: "Reading web page…",
    done: "Read web page",
  },
  "server:URL_CONTEXT": {
    running: "Reading web page…",
    done: "Read web page",
  },
};

export function getToolActivityLabel(toolName: string): {
  running: string;
  done: string;
} {
  if (CHAT_TOOL_LABELS[toolName]) {
    return CHAT_TOOL_LABELS[toolName];
  }
  const normalized = toolName.toLowerCase();
  if (normalized.includes("search")) {
    return { running: "Searching the web…", done: "Searched the web" };
  }
  if (normalized.includes("url_context") || normalized.includes("url")) {
    return { running: "Reading web page…", done: "Read web page" };
  }
  return {
    running: `Running ${toolName}…`,
    done: `Completed ${toolName}`,
  };
}
