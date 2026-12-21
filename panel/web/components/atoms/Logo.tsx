import { useId } from "react";

export function Logo({ size = 28 }: { size?: number }) {
  const id = useId();
  return (
    <svg className="logo" viewBox="0 0 512 512" width={size} height={size} role="img" aria-label="runit">
      <defs><clipPath id={id}><rect x="56" y="84.4" width="400" height="343.2" /></clipPath></defs>
      <g clipPath={`url(#${id})`} stroke="none">
        <polygon className="bar b1 from-top" points="69.0,139.4 141.6,139.4 207.6,251.6 141.6,370.4 69.0,370.4 135.0,253.8" />
        <polygon className="bar b2 from-bottom" points="187.8,139.4 258.2,139.4 326.4,253.8 225.2,427.6 154.8,427.6 251.6,258.2" />
        <polygon className="bar b3 from-top" points="271.4,84.4 344.0,84.4 443.0,253.8 374.8,370.4 302.2,370.4 368.2,251.6" />
      </g>
    </svg>
  );
}
