"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function OpenProgramme() {
  const router = useRouter();
  const [id, setId] = useState("");
  const valid = /^\d+$/.test(id) && id !== "0";
  return (
    <form className="flex flex-col gap-2" onSubmit={(e) => { e.preventDefault(); if (valid) router.push(`/program/${id}`); }}>
      <Label htmlFor="open-id">Programme ID</Label>
      <div className="flex gap-2">
        <Input id="open-id" enterKeyHint="go" inputMode="numeric" name="programme-id" autoComplete="off" placeholder="e.g. 1…" value={id} onChange={(e) => setId(e.target.value.trim())} className="max-w-32" />
        <Button type="submit" variant="outline" disabled={!valid}>Open</Button>
      </div>
    </form>
  );
}
