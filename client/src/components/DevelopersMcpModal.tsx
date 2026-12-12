import React, { useState } from 'react';
import { BookOpen, Code2, Copy, Cpu, ExternalLink, Terminal, X } from 'lucide-react';
import type { Lang } from '../i18n';

interface DevelopersMcpModalProps {
  lang: Lang;
  onClose: () => void;
  onOpenProPortal: () => void;
}

export const DevelopersMcpModal: React.FC<DevelopersMcpModalProps> = ({
  lang,
  onClose,
  onOpenProPortal
}) => {
  const ar = lang === 'ar';
  const [copied, setCopied] = useState<string | null>(null);
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://domtak.ai';

  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        domtak: {
          command: 'node',
          args: ['mcp/domtak-mcp-server.js'],
          env: {
            DOMTAK_API_URL: origin,
            DOMTAK_API_KEY: 'dtk_live_YOUR_CREATOR_API_KEY'
          }
        }
      }
    },
    null,
    2
  );

  const copy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl max-h-[90vh] rounded-3xl bg-zinc-950 border border-zinc-800 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-800 bg-zinc-900/80 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-base md:text-lg font-extrabold text-white">
                {ar ? 'مركز المطورين وبروتوكول MCP — دُم تَك.ai' : 'DomTak.ai Developers, REST API & MCP Docs'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {ar
                  ? 'المعيار العالمي لربط وكلاء الذكاء الاصطناعي ومنصات النشر والإعلانات مع دُم تَك.ai'
                  : 'Global standard MCP & REST integration guide for AI Agents, Studios, and Publishing Platforms'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-xs text-zinc-300">
          {/* Standard Discovery Links */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <a
              href="/llms.txt"
              target="_blank"
              rel="noreferrer"
              className="rounded-2xl bg-zinc-900/90 hover:bg-zinc-900 border border-zinc-800 hover:border-cyan-500/40 p-4 flex items-center justify-between transition"
            >
              <div>
                <div className="font-bold text-white flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-cyan-400" /> /llms.txt
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {ar ? 'دليل القراءة التلقائي لوكلاء الذكاء الاصطناعي' : 'Machine-readable AI Agent Documentation'}
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-zinc-500" />
            </a>
            <a
              href="/.well-known/mcp.json"
              target="_blank"
              rel="noreferrer"
              className="rounded-2xl bg-zinc-900/90 hover:bg-zinc-900 border border-zinc-800 hover:border-violet-500/40 p-4 flex items-center justify-between transition"
            >
              <div>
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Terminal className="w-4 h-4 text-violet-400" /> /.well-known/mcp.json
                </div>
                <div className="text-[11px] text-zinc-400 mt-0.5">
                  {ar ? 'ملف الاكتشاف القياسي لبروتوكول MCP' : 'Standard MCP Auto-Discovery Manifest'}
                </div>
              </div>
              <ExternalLink className="w-4 h-4 text-zinc-500" />
            </a>
          </div>

          {/* 3-Step Quick Start */}
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
                <Code2 className="w-4 h-4 text-violet-400" />
                {ar ? 'تشغيل DomTak MCP على أي وكيل AI (3 خطوات)' : 'Connect DomTak MCP to Any AI Agent (3 Steps)'}
              </h3>
              <button
                type="button"
                onClick={() => copy('mcp', mcpConfig)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> {copied === 'mcp' ? (ar ? 'تم النسخ' : 'Copied') : ar ? 'نسخ الإعداد' : 'Copy JSON'}
              </button>
            </div>
            <ol className="list-decimal ps-5 space-y-1 text-zinc-300">
              <li>{ar ? 'افتح بوابة المبدعين ← «محتواي والتعليقات وAPI» وأنشئ مفتاح X-DomTak-API-Key.' : 'Open Pro Studio → Content, Comments & API and generate your X-DomTak-API-Key.'}</li>
              <li>{ar ? 'الصق الكود التالي في إعدادات MCP لوكيلك (Gemini / Claude / Antigravity / Cursor).' : 'Paste the JSON config below into your AI agent MCP configuration.'}</li>
              <li>{ar ? 'اطلب من الوكيل إدارة إصداراتك، تعديل الهاشتاج، والرد على تعليقات الجمهور تلقائياً.' : 'Ask your agent to manage releases, update hashtags, and reply to fan comments automatically.'}</li>
            </ol>
            <pre dir="ltr" className="rounded-xl bg-black/80 border border-zinc-800 p-4 text-[11px] font-mono text-cyan-200 overflow-x-auto">
              {mcpConfig}
            </pre>
          </div>

          {/* Available MCP Tools & REST Endpoints */}
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800 p-5 space-y-2.5 font-mono text-[11px]" dir="ltr">
            <div className="text-xs font-sans font-bold text-emerald-300">Available MCP Tools & REST API v1 Endpoints</div>
            <div><span className="text-violet-300">domtak_list_content</span> → GET /api/v1/creator/content</div>
            <div><span className="text-violet-300">domtak_edit_content</span> → PATCH /api/v1/creator/content/:id</div>
            <div><span className="text-violet-300">domtak_delete_content</span> → DELETE /api/v1/creator/content/:id</div>
            <div><span className="text-cyan-300">domtak_list_comments</span> → GET /api/v1/creator/comments</div>
            <div><span className="text-cyan-300">domtak_reply_comment</span> → POST /api/v1/creator/comments/:id/reply</div>
            <div><span className="text-cyan-300">domtak_moderate_comment</span> → PATCH /api/v1/creator/comments/:id</div>
            <div><span className="text-amber-300">domtak_list_custom_requests</span> → GET /api/custom-requests</div>
            <div><span className="text-amber-300">domtak_list_characters</span> → GET /api/lora/jobs</div>
            <div><span className="text-emerald-300">domtak_get_analytics</span> → GET /api/creator/analytics</div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-zinc-800 bg-zinc-900/60 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenProPortal();
            }}
            className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
          >
            {ar ? 'إنشاء مفتاح API من الاستوديو' : 'Generate API Key in Studio'}
          </button>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold cursor-pointer">
            {ar ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
