// src/app/request-product/page.tsx

import ProductRequestForm from "@/components/ProductRequestForm";
import Testimonials from "@/components/home/Testimonials";

export default function RequestProductPage() {
  return (
    <main className="w-full min-h-screen bg-zinc-950 py-20 px-6">
      <div className="max-w-xl mx-auto">

        {/* Header */}
        <div className="flex flex-col gap-2 mb-10 text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-red-500">
            Can't Find what you're looking for?
          </span>
          <h1 className="text-4xl font-black text-white uppercase">
            Request a Product
          </h1>
          <p className="text-zinc-400 text-lg">
            Fill in the form and we'll dig deep and source it for you.
          </p>
        </div>

        {/* Our objective */}
        <section className="mb-10 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 text-left">
          <h2 className="text-lg font-black uppercase text-white">Why we do this</h2>
          <p className="mt-2 text-zinc-300">
            Pulse Gear exists to find the right gear for people who run, ride and train in Egypt, where good sports gear is hard to find at a fair price.
            We do not keep a fixed catalogue. If you need a watch, a chest strap, shoes or an accessory, tell us what you are looking for and we search Europe and our client network until we find it.
          </p>
          <ul className="mt-4 space-y-2 text-sm text-zinc-300">
            <li>🔎 <b className="text-white">You tell us the product.</b> A name, a link or just what it should do.</li>
            <li>💬 <b className="text-white">We reply with a real price</b> and the delivery time, before you commit to anything.</li>
            <li>📦 <b className="text-white">We source it, check it and deliver it</b> to your door anywhere in Egypt.</li>
          </ul>
          {/* Real customer quotes are shown below the form. */}
          <p className="mt-4 text-sm text-zinc-500">Typical requests: a Garmin Forerunner, a Polar H10 strap, running shoes in a hard-to-find size, or a second-hand watch from one of our clients.</p>
        </section>

        {/* Form Card */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8">
          <ProductRequestForm />
        </div>

      </div>

      {/* what real customers said (src/content/testimonials.ts) */}
      <div className="mx-auto mt-16 max-w-4xl"><Testimonials /></div>
    </main>
  );
}