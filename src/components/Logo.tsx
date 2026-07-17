import Image from "next/image";

type LogoProps = {
  className?: string;
  height?: number;
};

export default function Logo({ className, height = 32 }: LogoProps) {
  return (
    <Image
      src="/logo_padi.svg"
      alt="PadiUMKM"
      width={height * (234 / 129)}
      height={height}
      priority
      className={className}
    />
  );
}
