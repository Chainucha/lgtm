export function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-header px-6 py-3">
        <h1 className="text-[26px] leading-tight font-bold text-wordmark">lgtm</h1>
      </header>
      <main className="grid flex-1 place-items-center p-6">
        <p className="text-soft">No tasks yet</p>
      </main>
    </div>
  );
}
