const PROBLEMS = [
  {
    title: "INV/001 ≠ INV-001",
    text: "The same bill is written differently in your books and in the portal, so exact Excel lookups miss it.",
  },
  {
    title: "Suppliers file late or wrong",
    text: "A missing or mistyped GSTR-1 entry means the credit never shows up in GSTR-2B.",
  },
  {
    title: "Nobody explains why",
    text: "Owners see a lower credit and a bigger tax bill, with no idea which supplier to call.",
  },
];

export function ProblemSection() {
  return (
    <section className="border-y border-line bg-white">
      <div className="mx-auto max-w-300 px-4 py-14 sm:px-6 lg:py-18">
        <h2 className="heading max-w-160 text-[28px] font-bold sm:text-4xl">
          Matching bills by hand loses money every month.
        </h2>
        <div className="mt-9 grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
          {PROBLEMS.map((problem) => (
            <div
              key={problem.title}
              className="rounded-2xl border border-line p-6 transition duration-250 hover:-translate-y-[3px] hover:border-[#C9D0DA] hover:shadow-[0_14px_32px_-16px_rgba(11,18,32,0.25)]"
            >
              <p className="heading tabular text-lg font-semibold">{problem.title}</p>
              <p className="mt-2.5 text-[15px] leading-relaxed text-muted">{problem.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
