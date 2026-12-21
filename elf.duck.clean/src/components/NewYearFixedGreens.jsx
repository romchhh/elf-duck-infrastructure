import hvoyaBottomLeft from "../assets/newyear/hvoya-bottom-left.webp";
import hvoyaBottomRight from "../assets/newyear/hvoya-bottom-right.webp";
import hvoyaLeftLights from "../assets/newyear/hvoya-left-lights.webp";

/** Fixed viewport spruce corners — stay on screen while pages scroll. */
export default function NewYearFixedGreens() {
  return (
    <div className="nyFixedGreens" aria-hidden="true">
      <img
        className="nyFixedGreens__left"
        src={hvoyaLeftLights}
        alt=""
        draggable="false"
      />
      <img
        className="nyFixedGreens__bottomLeft"
        src={hvoyaBottomLeft}
        alt=""
        draggable="false"
      />
      <img
        className="nyFixedGreens__bottomRight"
        src={hvoyaBottomRight}
        alt=""
        draggable="false"
      />
    </div>
  );
}
