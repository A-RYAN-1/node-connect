import React, { useContext, useEffect, useRef, useState } from "react";

import { ChatAppContext } from "../Context/ChatAppContext";

// A small preview in the thread; a press opens it full screen.
const Frame = ({ url }) => {
  const viewer = useRef(null);
  return (
    <>
      <button type="button" className="picture" aria-label="Open picture" onClick={() => viewer.current.showModal()}>
        <img src={url} alt="Picture in this chat" />
      </button>
      <dialog ref={viewer} className="viewer" aria-label="Picture">
        <img src={url} alt="Picture in this chat, full size" />
        <form method="dialog">
          <button type="submit" className="btn">
            Close
          </button>
        </form>
      </dialog>
    </>
  );
};

const Stored = ({ image }) => {
  const { loadPicture } = useContext(ChatAppContext);
  const [url, setUrl] = useState(undefined);
  const { id, peer, group } = image;

  useEffect(() => {
    let current = true;
    loadPicture({ id, peer, group }).then((found) => current && setUrl(found));
    return () => {
      current = false;
    };
  }, [id, peer, group, loadPicture]);

  if (url) return <Frame url={url} />;
  return <div className="picture-empty">{url === null ? "This picture is no longer available." : "Decrypting"}</div>;
};

// url: a picture still on this device; image: one to fetch and decrypt.
const Picture = ({ url, image }) => (url ? <Frame url={url} /> : <Stored image={image} />);

export default Picture;
