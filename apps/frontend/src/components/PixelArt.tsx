export function PixelGift({
  open = false,
  className,
}: {
  open?: boolean
  className?: string
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path fill="#292132" d="M8 53h48v5H8zM11 27h42v27H11z" />
      <path fill="#c52037" d="M13 29h38v23H13z" />
      <path fill="#831f35" d="M43 32h8v20h-8zM13 48h30v4H13z" />
      <path
        fill="#f35a51"
        d="M17 33h5v4h-5zM22 40h3v3h-3zM36 40h4v4h-4zM16 45h4v3h-4z"
      />
      <path fill="#f6c154" d="M28 29h8v23h-8z" />
      <path fill="#f8e98c" d="M28 29h3v23h-3z" />
      {open && (
        <path
          fill="#fff3a0"
          d="M6 17h3v7H6zM4 19h7v3H4zM54 12h3v9h-3zM51 15h9v3h-9zM48 22h3v3h-3z"
        />
      )}
      <g transform={open ? 'translate(5,-9) rotate(-17 32 26)' : undefined}>
        <path fill="#292132" d="M6 21h52v13H6zM17 9h12v3h6V9h12v12H17z" />
        <path fill="#f35a51" d="M8 23h48v4H8z" />
        <path fill="#c52037" d="M8 27h48v5H8z" />
        <path fill="#f6c154" d="M19 11h7v3h4v4h4v-4h4v-3h7v8h-9v13h-8V19h-9z" />
        <path fill="#fff0a0" d="M21 13h5v3h-5zM38 13h5v3h-5zM28 21h3v11h-3z" />
      </g>
    </svg>
  )
}

export function PixelPerson() {
  return (
    <svg
      viewBox="0 0 32 32"
      width="56"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <path
        fill="#000080"
        d="M10 3h12v3h3v12h-4v3h5v3h3v6H3v-6h3v-3h5v-3H7V6h3z"
      />
      <path fill="#ffe1a4" d="M10 9h12v8h-3v3h-6v-3h-3z" />
      <path fill="#396ea3" d="M7 25h5v-3h8v3h5v3H7z" />
      <path fill="#35314e" d="M12 12h2v2h-2zM18 12h2v2h-2z" />
    </svg>
  )
}

export function PixelTree() {
  return (
    <svg viewBox="0 0 84 100" aria-hidden="true" shapeRendering="crispEdges">
      <path
        fill="#b9ddcd"
        d="M40 1h4v16h-4zM34 7h16v4H34zM40 19h4v9h6v10h6v8h8v9h-9l15 19H60l16 16H8l16-16H14l15-19h-9l8-9v-8h6V28h6z"
      />
      <path
        fill="#008080"
        d="M24 64h12v5H24zM44 50h10v5H44zM34 41h8v5h-8zM37 78h12v5H37zM56 74h6v5h-6zM29 56h6v4h-6z"
      />
      <path
        fill="#b9ddcd"
        d="M36 90h12v8H36zM3 32h3v8H3zM0 35h9v2H0zM74 25h3v8h-3zM71 28h9v2h-9z"
      />
    </svg>
  )
}
