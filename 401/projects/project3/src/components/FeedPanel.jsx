export default function FeedPanel({
  me,
  users,
  posts,
  draftPost,
  setDraftPost,
  onCreatePost,
  onToggleLike,
  commentDrafts,
  setCommentDrafts,
  onAddComment,
  fmt
}) {
  return (
    <section className="panel">
      <h2>Feed</h2>
      <div className="row">
        <input
          value={draftPost}
          onChange={(e) => setDraftPost(e.target.value)}
          placeholder="Share something..."
        />
        <button onClick={onCreatePost}>Post</button>
      </div>
      <div className="stack">
        {posts.map((post) => {
          const author = users.find((u) => u.id === post.authorId);
          return (
            <article key={post.id} className="post">
              <header>
                <strong>{author?.fullName || "Unknown"}</strong>
                <span>@{author?.username || "user"}</span>
                <time>{fmt(post.createdAt)}</time>
              </header>
              <p>{post.content}</p>
              <div className="row small-gap">
                <button onClick={() => onToggleLike(post.id)}>
                  {post.likes.includes(me.id) ? "Unlike" : "Like"} ({post.likes.length})
                </button>
              </div>

              <div className="comments">
                {post.comments.map((comment) => {
                  const cAuthor = users.find((u) => u.id === comment.authorId);
                  return (
                    <p key={comment.id}>
                      <strong>@{cAuthor?.username || "user"}</strong> {comment.content}
                    </p>
                  );
                })}
                <div className="row">
                  <input
                    value={commentDrafts[post.id] || ""}
                    onChange={(e) =>
                      setCommentDrafts((prev) => ({
                        ...prev,
                        [post.id]: e.target.value
                      }))
                    }
                    placeholder="Write a comment"
                  />
                  <button onClick={() => onAddComment(post.id)}>Comment</button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
