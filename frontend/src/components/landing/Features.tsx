const FEATURES = [
  { title: "Credit at risk, in rupees", text: "See exactly how much credit is stuck this month, and with which supplier." },
  { title: "Review with the bill beside you", text: "Low-confidence AI reads are flagged and shown next to the original image." },
  { title: "A message for every supplier", text: "Each problem comes with a ready message. Copy it into WhatsApp or email." },
  { title: "Share a view-only link", text: "Send the business owner a simple report they can open without an account." },
  { title: "Excel and PDF out", text: "Download the full reconciliation as Excel, or a clean summary as PDF." },
  { title: "Audit log", text: "Every edit to a bill or match is recorded with who and when." },
];

export function Features() {
  return (
    <section id="features" className="bg-ink text-gray-200">
      <div className="mx-auto max-w-300 px-4 py-14 sm:px-6 lg:py-20">
        <h2 className="heading text-[28px] font-bold text-white sm:text-4xl">Built for the people who do the work.</h2>

        {/* the 1px gap shows the grey background through, drawing the grid lines */}
        <div className="mt-10 grid grid-cols-[repeat(auto-fit,minmax(min(320px,100%),1fr))] gap-px overflow-hidden rounded-[18px] border border-gray-700 bg-gray-700">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              // on hover a thin indigo line grows across the top (the ::before element)
              className="group relative bg-ink p-7 transition-colors duration-300 before:absolute before:top-0 before:left-0 before:h-0.5 before:w-0 before:bg-[linear-gradient(90deg,#818CF8,#4F46E5)] before:transition-[width] before:duration-450 hover:bg-[#161E30] hover:before:w-full"
            >
              <p className="heading text-lg font-semibold text-white">{feature.title}</p>
              <p className="mt-2 text-[15px] leading-relaxed text-gray-400">{feature.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
