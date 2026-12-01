import Link from "next/link";
import { NewLeadForm } from "@/components/NewLeadForm";
import { Icon } from "@/components/Icon";

export default function NewLead() {
  return (
    <>
      <div className="ph"><Link className="ib" href="/leads" aria-label="Back"><Icon name="back" /></Link><h1>Add lead</h1></div>
      <section className="card"><NewLeadForm /></section>
    </>
  );
}
