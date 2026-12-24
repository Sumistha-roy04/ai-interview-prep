import { Suspense } from "react";
import Image from "next/image";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · Interview Room" };

export default function LoginPage() {
  return (
    <>
      <SiteHeader />
      <main className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="mx-auto flex w-full max-w-md flex-col justify-center gap-6 px-4 py-12 sm:px-6">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
        <div className="relative hidden bg-sidebar lg:block">
          <Image
            src="/interviewers/hero.webp"
            alt=""
            fill
            preload
            sizes="55vw"
            className="object-cover"
          />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
