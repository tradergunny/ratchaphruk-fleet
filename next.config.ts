import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

const nextConfig: NextConfig = {
  // pdfkit and its font engine read files at run time: load them with Node's
  // own require rather than bundling them (issue 19).
  serverExternalPackages: ["pdfkit"],
  // The Thai fonts of the frozen requisition PDF are read from disk when the
  // Mechanic signs (lib/requisition-pdf.ts): make sure deployed functions
  // carry them.
  outputFileTracingIncludes: {
    "/requisitions/**": ["./lib/pdf-fonts/*.woff"],
  },
};

export default withNextIntl(nextConfig);
