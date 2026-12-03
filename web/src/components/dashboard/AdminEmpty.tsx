export default function Empty({title,children}:{title:string;children:string}){
  return <div className="admin-empty"><strong>{title}</strong><p>{children}</p></div>;
}
