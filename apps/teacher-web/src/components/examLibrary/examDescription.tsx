export function ExamDescription({ description }: { description: string }) {
  const textClass = "whitespace-pre-wrap break-words text-sm leading-relaxed text-stone-600";
  if (description.length <= 240 && description.split("\n").length <= 3) {
    return <p className={`mt-3 ${textClass}`}>{description}</p>;
  }
  return (
    <details className="group mt-3" key={description}>
      <summary className="cursor-pointer text-sm font-medium text-stone-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#465a3b]">
        Description <span className="font-normal text-stone-500 group-open:hidden">· Show more</span>
        <span className="hidden font-normal text-stone-500 group-open:inline">· Show less</span>
      </summary>
      <p className={`mt-2 ${textClass}`}>{description}</p>
    </details>
  );
}
