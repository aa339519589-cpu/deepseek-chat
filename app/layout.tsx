import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Chat API — DeepSeek',
  description: '一个安静的对话界面，通过 DeepSeek API 进行交流。',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen flex flex-col">
        {children}
      </body>
    </html>
  );
}
