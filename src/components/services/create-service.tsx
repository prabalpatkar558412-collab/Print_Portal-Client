"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { usePortal } from "@/hooks/use-portal";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
export function CreateService() {
  const { mutate, busy } = usePortal();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus size={16} />
        Add service
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Add a service"
        description="New services start disabled. Map an approved provider before making them available."
        wide
      >
        <form
          className="stack-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const v = Object.fromEntries(new FormData(e.currentTarget));
            try {
              await mutate("admin/service-create", {
                ...v,
                price: Math.round(Number(v.price) * 100),
                distributor_price: Math.round(Number(v.distributor_price) * 100),
                provider_cost: Math.round(Number(v.provider_cost) * 100),
              });
              setOpen(false);
              toast.success("Service added in disabled state");
            } catch {}
          }}
        >
          <div className="form-grid">
            <label>
              Service name
              <input name="name" required minLength={2} maxLength={100} />
            </label>
            <label>
              Unique service code
              <input name="code" pattern="[a-z0-9-]{3,40}" placeholder="new-service" required />
            </label>
            <label className="span-full">
              Description
              <input name="description" required maxLength={250} />
            </label>
            <label>
              Category
              <select name="category">
                <option>Documents</option>
                <option>Utilities</option>
                <option>Recharge</option>
              </select>
            </label>
            <label>
              Service icon
              <select name="icon">
                <option value="id">Document card</option>
                <option value="car">Vehicle</option>
                <option value="farmer">Farmer</option>
                <option value="electricity">Electricity</option>
                <option value="mobile">Mobile</option>
                <option value="dth">DTH</option>
              </select>
            </label>
            <label>
              Retailer price (INR)
              <input name="price" type="number" min="0.01" max="10000" step="0.01" required />
            </label>
            <label>
              Distributor price (INR)
              <input
                name="distributor_price"
                type="number"
                min="0.01"
                max="10000"
                step="0.01"
                required
              />
            </label>
            <label>
              Provider cost (INR)
              <input name="provider_cost" type="number" min="0" max="10000" step="0.01" required />
            </label>
            <label>
              Reference field label
              <input
                name="reference_label"
                placeholder="Customer reference"
                required
                minLength={3}
                maxLength={80}
              />
            </label>
          </div>
          <div className="confirmation-box">
            <label>
              Reason for adding this service
              <textarea name="reason" required minLength={5} maxLength={500} />
            </label>
            <label className="checkbox-label">
              <input type="checkbox" required />
              <span>I have reviewed this service and confirm the addition.</span>
            </label>
          </div>
          <Button disabled={busy}>Create disabled service</Button>
        </form>
      </Dialog>
    </>
  );
}
