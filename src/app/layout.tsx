import type { Metadata } from "next";
import "./globals.css";
import { ModbusProvider } from "@/context/ModbusContext";
import { LanguageProvider } from "@/context/LanguageContext";
import { ProjectProvider } from "@/context/ProjectContext";
import { ThemeProvider } from "@/context/ThemeContext";
import Navigation from "@/components/Navigation";
import RemoteGuard from "@/components/RemoteGuard";
import UpdateNotification from "@/components/UpdateNotification";
import AutomationBridge from "@/components/AutomationBridge";

export const metadata: Metadata = {
  title: "ModScan Pro Community - Address Scanner & Configuration Tool",
  description: "Scan Modbus RTU devices and change their addresses",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th">
      <body
        className="font-sans antialiased min-h-screen bg-app-bg text-app-text"
      >
        <ThemeProvider>
          <ModbusProvider>
            <LanguageProvider>
              <ProjectProvider>
                  <RemoteGuard>
                    <AutomationBridge />
                    <div className="flex min-h-screen">
                      <Navigation />
                      <div className="flex-1 flex flex-col min-w-0">
                        {/* Mobile spacer for top bar */}
                        <div className="lg:hidden h-14" />
                        <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-10 py-8">
                          {children}
                        </main>
                        <UpdateNotification />
                        <footer className="border-t border-app-border mt-auto bg-app-surface/70 backdrop-blur-md">
                          <div className="max-w-6xl mx-auto px-6 lg:px-10 py-4">
                            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                              <div className="flex items-center gap-2">
                                <img
                                  src="/logo.png"
                                  alt="ModScan"
                                  className="w-5 h-5 opacity-75"
                                />
                                <span className="text-xs font-medium text-app-text">
                                  ModScan Community
                                </span>
                              </div>
                              <p className="text-xs text-app-muted">
                                © {new Date().getFullYear()} NounX Lab ·{" "}
                                <a
                                  href="https://modscan.nounxlab.com"
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="hover:text-app-text transition-colors"
                                >
                                  modscan.nounxlab.com
                                </a>
                              </p>
                            </div>
                          </div>
                        </footer>
                      </div>
                    </div>
                  </RemoteGuard>
              </ProjectProvider>
            </LanguageProvider>
          </ModbusProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
