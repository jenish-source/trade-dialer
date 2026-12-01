import Link from "next/link";
import { Icon } from "@/components/Icon";
import { ImportLeads } from "@/components/ImportLeads";

export default function ImportPage() {
  return (
    <>
      <div className="ph"><Link className="ib" href="/leads" aria-label="Back"><Icon name="back" /></Link><h1>Import leads</h1></div>
      <section className="card"><ImportLeads /></section>
    </>
  );
}
